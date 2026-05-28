import * as cdk from 'aws-cdk-lib';
import * as bedrockagentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';

export interface AgentCoreGatewayHelloTargetStackProps extends cdk.StackProps {
  readonly envName: string;
  readonly resourcePrefix: string;
  readonly gatewayIdentifier: string;
  readonly gatewayServiceRole: iam.IRole;
}

/**
 * Lambda-backed MCP target attached to the va-op-alpha-ts AgentCore
 * Gateway. Exposes a single tool — `say_hello` — so the gateway shows
 * up in the AWS Bedrock AgentCore console's **Tools and Gateways**
 * page with at least one discoverable tool.
 *
 * The pattern mirrors `itops-orc-main/infrastructure/lib/gateway-fs-target-stack.ts`
 * (Lambda target + inline tool schema + `GATEWAY_IAM_ROLE` credential
 * provider) but keeps the handler intentionally trivial: it's a
 * smoke-test surface for the gateway, not a production tool. Real
 * agent tools (e.g. `infra_validate`'s S3 / Postgres surfaces) can be
 * added in sibling target stacks once we decide which surfaces should
 * be reachable from outside the runtime container.
 */
export class AgentCoreGatewayHelloTargetStack extends cdk.Stack {
  public readonly helloFunction: lambda.Function;
  public readonly target: bedrockagentcore.CfnGatewayTarget;
  public readonly targetIdOutput: cdk.CfnOutput;
  public readonly functionArnOutput: cdk.CfnOutput;

  public constructor(scope: Construct, id: string, props: AgentCoreGatewayHelloTargetStackProps) {
    super(scope, id, props);

    const { envName, resourcePrefix, gatewayIdentifier, gatewayServiceRole } = props;

    const logGroup = new logs.LogGroup(this, 'HelloToolLogs', {
      logGroupName: `/aws/lambda/${resourcePrefix}-${envName}-gateway-hello`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const executionRole = new iam.Role(this, 'HelloToolRole', {
      roleName: `${resourcePrefix}-${envName}-gateway-hello`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: `va-op-alpha-ts gateway hello tool Lambda role (${envName})`,
      maxSessionDuration: cdk.Duration.hours(1),
    });
    executionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'WriteLogs',
        actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [logGroup.logGroupArn],
      }),
    );

    this.helloFunction = new lambda.Function(this, 'HelloToolFunction', {
      functionName: `${resourcePrefix}-${envName}-gateway-hello`,
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      handler: 'index.handler',
      code: lambda.Code.fromInline(HELLO_TOOL_HANDLER),
      role: executionRole,
      logGroup,
      memorySize: 128,
      timeout: cdk.Duration.seconds(10),
      environment: {
        ENV: envName,
        PROJECT: resourcePrefix,
      },
      description: `va-op-alpha-ts gateway smoke-test tool: say_hello (${envName})`,
      tracing: lambda.Tracing.ACTIVE,
    });

    new iam.Policy(this, 'GatewayInvokeHelloPolicy', {
      policyName: `${resourcePrefix}-${envName}-gateway-invoke-hello`,
      roles: [gatewayServiceRole],
      statements: [
        new iam.PolicyStatement({
          sid: 'InvokeHelloLambda',
          actions: ['lambda:InvokeFunction'],
          resources: [this.helloFunction.functionArn],
        }),
      ],
    });

    this.target = new bedrockagentcore.CfnGatewayTarget(this, 'HelloTarget', {
      gatewayIdentifier,
      name: 'hello',
      description: 'va-op-alpha-ts smoke-test MCP target exposing the say_hello tool.',
      targetConfiguration: {
        mcp: {
          lambda: {
            lambdaArn: this.helloFunction.functionArn,
            toolSchema: {
              inlinePayload: helloToolSchema(),
            },
          },
        },
      },
      credentialProviderConfigurations: [
        {
          credentialProviderType: 'GATEWAY_IAM_ROLE',
        },
      ],
    });

    this.targetIdOutput = new cdk.CfnOutput(this, 'HelloTargetId', {
      value: this.target.attrTargetId,
      description: 'Gateway target identifier for the hello tool',
      exportName: `${id}-HelloTargetId`,
    });
    this.functionArnOutput = new cdk.CfnOutput(this, 'HelloFunctionArn', {
      value: this.helloFunction.functionArn,
      description: 'ARN of the Lambda backing the hello tool',
      exportName: `${id}-HelloFunctionArn`,
    });
  }
}

function helloToolSchema(): bedrockagentcore.CfnGatewayTarget.ToolDefinitionProperty[] {
  return [
    {
      name: 'say_hello',
      description: 'Return a friendly greeting for the supplied name. Smoke-test tool for the va-op-alpha-ts gateway.',
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Name of the person or system to greet.',
          },
        },
        required: ['name'],
      },
      outputSchema: {
        type: 'object',
        properties: {
          greeting: { type: 'string' },
          env: { type: 'string' },
          project: { type: 'string' },
        },
        required: ['greeting'],
      },
    },
  ];
}

const HELLO_TOOL_HANDLER = String.raw`
import os


def handler(event, context):
    name = (event or {}).get("name", "world")
    return {
        "greeting": f"Hello, {name}! (from va-op-alpha-ts gateway)",
        "env": os.environ.get("ENV", "unknown"),
        "project": os.environ.get("PROJECT", "va-op-alpha-ts"),
    }
`;
