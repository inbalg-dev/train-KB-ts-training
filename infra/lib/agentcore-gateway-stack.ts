import * as cdk from 'aws-cdk-lib';
import * as bedrockagentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

export interface AgentCoreGatewayStackProps extends cdk.StackProps {
  readonly envName: string;
  readonly resourcePrefix: string;
}

/**
 * CDK stack that provisions an AWS Bedrock AgentCore Gateway for the
 * va-op-alpha-ts pod, so the pod surfaces on the AgentCore console's
 * **Tools and Gateways** page.
 *
 * Design choices (mirroring
 * `itops-orc-main/infrastructure/lib/gateway-stack.ts`, the canonical
 * CDK reference for AgentCore Gateways in this account):
 *
 *   - One MCP gateway with `authorizerType=AWS_IAM` (SigV4). The TS pod
 *     is a backend service and has no Cognito user-pool dependency
 *     yet, so we mirror the *service* gateway pattern from
 *     `itopsorc-${env}-service-gateway` rather than the JWT-fronted
 *     user gateway.
 *   - Semantic tool discovery enabled (`searchType: SEMANTIC`) so
 *     gateway clients can search the registered tool catalogue.
 *   - A dedicated IAM service role assumed by
 *     `bedrock-agentcore.amazonaws.com`, scoped to this gateway's
 *     ARN via `aws:SourceArn`/`aws:SourceAccount` conditions
 *     (least-privilege confused-deputy guard, same as
 *     `itops-orc-main`).
 *
 * Target registration (the per-tool `AWS::BedrockAgentCore::GatewayTarget`
 * resources) lives in sibling stacks under
 * `infra/lib/agentcore-gateway-*-target-stack.ts` and consumes the
 * outputs exported here.
 */
export class AgentCoreGatewayStack extends cdk.Stack {
  public readonly gateway: bedrockagentcore.CfnGateway;
  public readonly serviceRole: iam.Role;
  public readonly gatewayArnOutput: cdk.CfnOutput;
  public readonly gatewayIdOutput: cdk.CfnOutput;
  public readonly gatewayUrlOutput: cdk.CfnOutput;
  public readonly serviceRoleArnOutput: cdk.CfnOutput;

  public constructor(scope: Construct, id: string, props: AgentCoreGatewayStackProps) {
    super(scope, id, props);

    const { envName, resourcePrefix } = props;
    const gatewayName = `${resourcePrefix}-gateway-${envName}`;

    this.serviceRole = new iam.Role(this, 'GatewayServiceRole', {
      roleName: `${resourcePrefix}-${envName}-gateway-service`,
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': this.account },
          ArnLike: {
            'aws:SourceArn': `arn:aws:bedrock-agentcore:${this.region}:${this.account}:gateway/${gatewayName}-*`,
          },
        },
      }),
      description: `va-op-alpha-ts AgentCore Gateway service role (${envName})`,
      maxSessionDuration: cdk.Duration.hours(1),
    });

    this.gateway = new bedrockagentcore.CfnGateway(this, 'Gateway', {
      name: gatewayName,
      description: `va-op-alpha-ts AgentCore Gateway (${envName}) — MCP surface for the pod's agent tools.`,
      roleArn: this.serviceRole.roleArn,
      authorizerType: 'AWS_IAM',
      protocolType: 'MCP',
      protocolConfiguration: {
        mcp: {
          instructions:
            'va-op-alpha-ts Gateway. Use semantic search to discover tools exposed by the pod (hello, echo, infra_validate agents).',
          searchType: 'SEMANTIC',
          supportedVersions: ['2025-03-26'],
        },
      },
      tags: {
        env: envName,
        service: 'gateway',
        project: resourcePrefix,
        'managed-by': 'cdk',
      },
    });

    this.gatewayArnOutput = new cdk.CfnOutput(this, 'GatewayArn', {
      value: this.gateway.attrGatewayArn,
      description: 'ARN of the va-op-alpha-ts AgentCore Gateway',
      exportName: `${id}-GatewayArn`,
    });
    this.gatewayIdOutput = new cdk.CfnOutput(this, 'GatewayIdentifier', {
      value: this.gateway.attrGatewayIdentifier,
      description: 'Gateway identifier used by GatewayTarget resources',
      exportName: `${id}-GatewayIdentifier`,
    });
    this.gatewayUrlOutput = new cdk.CfnOutput(this, 'GatewayUrl', {
      value: this.gateway.attrGatewayUrl,
      description: 'MCP endpoint URL of the gateway',
      exportName: `${id}-GatewayUrl`,
    });
    this.serviceRoleArnOutput = new cdk.CfnOutput(this, 'GatewayServiceRoleArn', {
      value: this.serviceRole.roleArn,
      description: 'IAM role assumed by AgentCore Gateway to invoke targets',
      exportName: `${id}-GatewayServiceRoleArn`,
    });
  }
}
