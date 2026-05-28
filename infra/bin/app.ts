#!/usr/bin/env npx tsx
/**
 * CDK app entry point for the va-op-alpha-ts AgentCore deployment.
 *
 * Instantiates one stack per environment. The target environment is
 * selected via CDK context:
 *
 *   cdk deploy -c env=dev
 *   cdk deploy -c env=staging
 *   cdk deploy -c env=prod
 *
 * Stacks deployed (per env):
 *
 *   - `AgentCoreRuntime-<env>`             — ECR image + IAM exec role
 *                                            + `AWS::BedrockAgentCore::Runtime`.
 *   - `AgentCoreGateway-<env>`             — `AWS::BedrockAgentCore::Gateway`
 *                                            (MCP, AWS_IAM, semantic search)
 *                                            so the TS pod surfaces on the
 *                                            **Tools and Gateways** console.
 *   - `AgentCoreGatewayHelloTarget-<env>`  — Lambda-backed
 *                                            `AWS::BedrockAgentCore::GatewayTarget`
 *                                            exposing one smoke-test tool
 *                                            (`say_hello`) so the gateway is
 *                                            not an empty shell.
 *
 * Adding more gateway tools: drop a sibling
 * `agentcore-gateway-<name>-target-stack.ts` and instantiate it here
 * with `gatewayIdentifier` / `gatewayServiceRole` taken from the
 * gateway stack instance.
 */
import * as cdk from 'aws-cdk-lib';
import { AgentCoreGatewayHelloTargetStack } from '../lib/agentcore-gateway-hello-target-stack.js';
import { AgentCoreGatewayStack } from '../lib/agentcore-gateway-stack.js';
import { AgentCoreRuntimeStack } from '../lib/agentcore-runtime-stack.js';

const app = new cdk.App();

const envName = (app.node.tryGetContext('env') as string | undefined) ?? 'dev';
const account = (app.node.tryGetContext('account') as string | undefined) ?? '975050352202';
const region = (app.node.tryGetContext('region') as string | undefined) ?? 'us-east-1';
const resourcePrefix =
  (app.node.tryGetContext('resourcePrefix') as string | undefined) ?? 'va-op-alpha-ts';
const artifactBucket =
  (app.node.tryGetContext('artifactBucket') as string | undefined) ??
  `bedrock-agentcore-code-${account}-${region}`;

new AgentCoreRuntimeStack(app, `AgentCoreRuntime-${envName}`, {
  env: { account, region },
  envName,
  resourcePrefix,
  artifactBucket,
  description: `Bedrock AgentCore Runtime for va-op-alpha-ts (${envName})`,
});

const gatewayStack = new AgentCoreGatewayStack(app, `AgentCoreGateway-${envName}`, {
  env: { account, region },
  envName,
  resourcePrefix,
  description: `Bedrock AgentCore Gateway for va-op-alpha-ts (${envName})`,
});

new AgentCoreGatewayHelloTargetStack(app, `AgentCoreGatewayHelloTarget-${envName}`, {
  env: { account, region },
  envName,
  resourcePrefix,
  gatewayIdentifier: gatewayStack.gateway.attrGatewayIdentifier,
  gatewayServiceRole: gatewayStack.serviceRole,
  description: `Bedrock AgentCore Gateway smoke-test target (hello) for va-op-alpha-ts (${envName})`,
});
