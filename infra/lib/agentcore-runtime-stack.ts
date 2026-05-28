import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import * as ecr_assets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AgentCoreRuntimeStackProps extends cdk.StackProps {
  readonly envName: string;
  readonly resourcePrefix: string;
  readonly artifactBucket: string;
}

/**
 * CDK stack that deploys the va-op-alpha-ts pod as a Bedrock AgentCore
 * Runtime.
 *
 * Resources created:
 *   - ECR image (via DockerImageAsset — automatic build + push)
 *   - IAM execution role (bedrock-agentcore trust)
 *   - AWS::BedrockAgentCore::Runtime
 *
 * Note: AgentCore auto-creates a DEFAULT endpoint per runtime that
 * cannot be deleted independently. We rely on it as the only
 * invocation route — invoke without `--qualifier` to use it.
 */
export class AgentCoreRuntimeStack extends cdk.Stack {
  public readonly runtimeArn: cdk.CfnOutput;
  public readonly runtimeId: cdk.CfnOutput;
  public readonly imageUri: cdk.CfnOutput;

  public constructor(scope: Construct, id: string, props: AgentCoreRuntimeStackProps) {
    super(scope, id, props);

    const { envName, resourcePrefix, artifactBucket } = props;
    const runtimeName = `${resourcePrefix.replaceAll('-', '_')}_${envName}`;

    // --- Docker image asset (builds + pushes to CDK-managed ECR) ---
    const image = new ecr_assets.DockerImageAsset(this, 'AgentCoreImage', {
      directory: path.resolve(__dirname, '../..'),
      file: 'Dockerfile.agentcore',
      platform: ecr_assets.Platform.LINUX_ARM64,
      exclude: ['node_modules', 'cdk.out', '.git', '.artifacts', 'coverage'],
    });

    // --- IAM execution role ---
    const executionRole = new iam.Role(this, 'ExecutionRole', {
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com'),
      description: `Bedrock AgentCore execution role for ${resourcePrefix}-${envName}`,
    });

    executionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ECRPull',
        actions: [
          'ecr:GetAuthorizationToken',
          'ecr:BatchCheckLayerAvailability',
          'ecr:GetDownloadUrlForLayer',
          'ecr:BatchGetImage',
        ],
        resources: ['*'],
      }),
    );

    executionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogs',
        actions: [
          'logs:CreateLogGroup',
          'logs:CreateLogStream',
          'logs:PutLogEvents',
          'logs:DescribeLogStreams',
        ],
        resources: ['*'],
      }),
    );

    executionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'BedrockInvoke',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: ['*'],
      }),
    );

    executionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'S3Artifacts',
        actions: ['s3:PutObject', 's3:GetObject', 's3:ListBucket'],
        resources: [
          `arn:aws:s3:::${artifactBucket}`,
          `arn:aws:s3:::${artifactBucket}/*`,
        ],
      }),
    );

    // --- Bedrock AgentCore Runtime (L1 / CfnResource) ---
    const runtime = new cdk.CfnResource(this, 'Runtime', {
      type: 'AWS::BedrockAgentCore::Runtime',
      properties: {
        AgentRuntimeName: runtimeName,
        AgentRuntimeArtifact: {
          ContainerConfiguration: {
            ContainerUri: image.imageUri,
          },
        },
        RoleArn: executionRole.roleArn,
        NetworkConfiguration: {
          NetworkMode: 'PUBLIC',
        },
        EnvironmentVariables: {
          NODE_ENV: 'production',
          VA_OP_ALPHA_PROFILE: 'aws_agentcore',
          LLM_PROVIDER: 'bedrock',
          AWS_REGION: this.region,
          AWS_ARTIFACT_BUCKET: artifactBucket,
          PORT: '8080',
          HOST: '0.0.0.0',
        },
        Tags: {
          Environment: envName,
          Project: resourcePrefix,
          ManagedBy: 'cdk',
        },
      },
    });
    runtime.node.addDependency(executionRole);

    // --- Stack outputs ---
    this.runtimeArn = new cdk.CfnOutput(this, 'AgentRuntimeArn', {
      value: runtime.getAtt('AgentRuntimeArn').toString(),
      description: 'ARN of the deployed AgentCore Runtime',
      exportName: `${id}-RuntimeArn`,
    });

    this.runtimeId = new cdk.CfnOutput(this, 'AgentRuntimeId', {
      value: runtime.getAtt('AgentRuntimeId').toString(),
      description: 'ID of the deployed AgentCore Runtime',
      exportName: `${id}-RuntimeId`,
    });

    this.imageUri = new cdk.CfnOutput(this, 'ImageUri', {
      value: image.imageUri,
      description: 'ECR image URI deployed to AgentCore',
      exportName: `${id}-ImageUri`,
    });
  }
}
