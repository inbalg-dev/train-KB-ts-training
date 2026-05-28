import { describe, expect, it } from 'vitest';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';

import {
  LangChainChatModelAdapter,
  LangGraphAgentWorkflow,
  createLangChainStructuredTools,
  fromLangChainMessage,
  toLangChainMessages,
} from '../index.js';
import type { TenantId, ToolId } from '@domain/index.js';
import type {
  LlmProviderPort,
  LlmRequest,
  LlmResponse,
  ToolExecutorPort,
  ToolInvocation,
  ToolResult,
} from '@ports/index.js';

class SequenceLlmProvider implements LlmProviderPort {
  readonly requests: LlmRequest[] = [];
  readonly #responses: string[];

  public constructor(responses: readonly string[]) {
    this.#responses = [...responses];
  }

  public complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const content = this.#responses.shift() ?? '{"type":"final","response":"done"}';

    return Promise.resolve({
      content,
      model: request.model,
      stopReason: 'stop',
      usage: {
        completionTokens: content.length,
        promptTokens: request.messages.reduce((total, message) => total + message.content.length, 0),
      },
    });
  }

  public health(): Promise<{ readonly ok: boolean }> {
    return Promise.resolve({ ok: true });
  }
}

class RecordingToolExecutor implements ToolExecutorPort {
  readonly invocations: ToolInvocation[] = [];

  public execute(invocation: ToolInvocation): Promise<ToolResult> {
    this.invocations.push(invocation);

    return Promise.resolve({
      durationMs: 3,
      exitCode: 0,
      stderr: '',
      stdout: `observed:${String(invocation.arguments['target'])}`,
      toolId: invocation.toolId,
      truncated: false,
    });
  }

  public health(): Promise<{ readonly ok: boolean }> {
    return Promise.resolve({ ok: true });
  }
}

class RecordingLangChainChatModel {
  readonly responses: BaseMessage[];
  readonly requests: BaseMessage[][] = [];

  public constructor(responses: readonly BaseMessage[]) {
    this.responses = [...responses];
  }

  public invoke(messages: readonly BaseMessage[]): Promise<BaseMessage> {
    this.requests.push([...messages]);
    return Promise.resolve(this.responses.shift() ?? new AIMessage('{"type":"final","response":"done"}'));
  }
}

const tenantId = '00000000-0000-4000-8000-000000000001' as TenantId;
const diagnoseLogToolId = '00000000-0000-4000-8000-000000000101' as ToolId;
const diagnoseLogTool = {
  description: 'Inspect application logs for likely failures.',
  inputSchema: { target: 'service name' },
  toolId: diagnoseLogToolId,
};

describe('LangGraphAgentWorkflow', () => {
  it('converts between local messages and LangChain messages', () => {
    const langChainMessages = toLangChainMessages([
      { content: 'system prompt', role: 'system' },
      { content: 'hello', role: 'user' },
      { content: 'hi', role: 'assistant' },
    ]);

    expect(langChainMessages[0]).toBeInstanceOf(SystemMessage);
    expect(langChainMessages[1]).toBeInstanceOf(HumanMessage);
    expect(langChainMessages[2]).toBeInstanceOf(AIMessage);
    expect(fromLangChainMessage(new AIMessage('done'))).toEqual({
      content: 'done',
      role: 'assistant',
    });
  });

  it('runs the workflow through a LangChain chat model adapter', async () => {
    const model = new RecordingLangChainChatModel([new AIMessage('{"type":"final","response":"from langchain"}')]);
    const workflow = new LangGraphAgentWorkflow({
      llm: new LangChainChatModelAdapter({ model, modelName: 'recording-chat' }),
    });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]?.[0]).toBeInstanceOf(SystemMessage);
    expect(model.requests[0]?.[1]).toBeInstanceOf(HumanMessage);
    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'from langchain',
    });
  });

  it('accepts a LangChain chat model directly in workflow options', async () => {
    const model = new RecordingLangChainChatModel([
      new AIMessage('{"type":"final","response":"direct langchain model"}'),
    ]);
    const workflow = new LangGraphAgentWorkflow({
      langChainModel: model,
      langChainModelName: 'recording-chat',
    });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'direct langchain model',
    });
  });

  it('translates LangChain tool calls into workflow tool requests', async () => {
    const model = new RecordingLangChainChatModel([
      new AIMessage({
        content: '',
        tool_calls: [
          {
            args: { target: 'api' },
            id: 'call-1',
            name: String(diagnoseLogToolId),
          },
        ],
      }),
      new AIMessage('{"type":"final","response":"tool call completed"}'),
    ]);
    const tools = new RecordingToolExecutor();
    const workflow = new LangGraphAgentWorkflow({
      llm: new LangChainChatModelAdapter({ model, modelName: 'recording-chat' }),
      toolCatalog: [diagnoseLogTool],
      tools,
    });

    const result = await workflow.run({
      input: 'diagnose api log',
      tenantId,
    });

    expect(tools.invocations).toHaveLength(1);
    expect(tools.invocations[0]).toMatchObject({
      arguments: { target: 'api' },
      toolId: diagnoseLogToolId,
    });
    expect(result.finalResponse).toBe('tool call completed');
  });

  it('creates LangChain structured tools backed by ToolExecutorPort', async () => {
    const tools = new RecordingToolExecutor();
    const [langChainTool] = createLangChainStructuredTools({
      maxOutputBytes: 1024,
      tenantId,
      timeoutMs: 250,
      toolCatalog: [diagnoseLogTool],
      tools,
    });

    expect(langChainTool?.name).toBe(String(diagnoseLogToolId));
    expect(langChainTool?.description).toBe(diagnoseLogTool.description);
    const output = await langChainTool?.invoke({ target: 'api' });

    expect(tools.invocations).toHaveLength(1);
    expect(tools.invocations[0]).toMatchObject({
      arguments: { target: 'api' },
      maxOutputBytes: 1024,
      tenantId,
      timeoutMs: 250,
      toolId: diagnoseLogToolId,
    });
    expect(JSON.parse(String(output))).toMatchObject({
      exitCode: 0,
      stdout: 'observed:api',
      toolId: diagnoseLogToolId,
    });
  });

  it('completes with a deterministic LLM final response', async () => {
    const llm = new SequenceLlmProvider(['{"type":"final","response":"diagnosis complete"}']);
    const workflow = new LangGraphAgentWorkflow({ llm });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'diagnosis complete',
      routeKind: 'langgraph_workflow',
      tenantId,
    });
    expect(result.steps.map((step) => step.node)).toEqual(['prepare', 'reason', 'finalize']);
  });

  it('executes structured tool requests and feeds observations back to the LLM', async () => {
    const llm = new SequenceLlmProvider([
      `{"type":"tool_request","toolId":"${diagnoseLogToolId}","arguments":{"target":"api"}}`,
      '{"type":"final","response":"api log diagnosed"}',
    ]);
    const tools = new RecordingToolExecutor();
    const workflow = new LangGraphAgentWorkflow({
      llm,
      toolCatalog: [diagnoseLogTool],
      tools,
    });

    const result = await workflow.run({
      input: 'diagnose api log',
      tenantId,
    });

    expect(tools.invocations).toHaveLength(1);
    expect(tools.invocations[0]).toMatchObject({
      arguments: { target: 'api' },
      tenantId,
      toolId: diagnoseLogToolId,
    });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[0]?.messages[0]?.content).toContain(String(diagnoseLogToolId));
    expect(llm.requests[0]?.messages[0]?.content).toContain(diagnoseLogTool.description);
    expect(llm.requests[1]?.messages.at(-1)?.content).toContain('observed:api');
    expect(llm.requests[1]?.messages.at(-1)?.content).toContain('truncated: false');
    expect(llm.requests[1]?.messages.at(-1)?.content).toContain('durationMs: 3');
    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'api log diagnosed',
    });
    expect(result.steps.map((step) => step.node)).toEqual([
      'prepare',
      'reason',
      'act',
      'observe',
      'reason',
      'finalize',
    ]);
  });

  it('stops with awaiting_human when the graph reaches its step budget', async () => {
    const llm = new SequenceLlmProvider([
      `{"type":"tool_request","toolId":"${diagnoseLogToolId}","arguments":{"target":"api"}}`,
      `{"type":"tool_request","toolId":"${diagnoseLogToolId}","arguments":{"target":"api"}}`,
    ]);
    const workflow = new LangGraphAgentWorkflow({
      llm,
      maxSteps: 4,
      toolCatalog: [diagnoseLogTool],
      tools: new RecordingToolExecutor(),
    });

    const result = await workflow.run({
      input: 'diagnose api log',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'awaiting_human',
      finalResponse: 'Step budget reached before completion.',
      routeKind: 'langgraph_workflow',
    });
    expect(result.steps.map((step) => step.node)).toEqual(['prepare', 'reason', 'act', 'observe', 'finalize']);
  });

  it('keeps a valid final response when it arrives exactly on the step budget', async () => {
    const llm = new SequenceLlmProvider(['{"type":"final","response":"budget edge complete"}']);
    const workflow = new LangGraphAgentWorkflow({ llm, maxSteps: 2 });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'completed',
      finalResponse: 'budget edge complete',
    });
  });

  it('fails when the LLM returns non-JSON output', async () => {
    const llm = new SequenceLlmProvider(['not-json']);
    const workflow = new LangGraphAgentWorkflow({ llm });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result.completionReason).toBe('failed');
    expect(result.finalResponse).toContain('JSON');
  });

  it('fails when the LLM returns an unsupported workflow shape', async () => {
    const llm = new SequenceLlmProvider(['{"type":"other"}']);
    const workflow = new LangGraphAgentWorkflow({ llm });

    const result = await workflow.run({
      input: 'diagnose failed unit test',
      tenantId,
    });

    expect(result).toMatchObject({
      completionReason: 'failed',
      finalResponse: 'Assistant response did not match the workflow schema.',
    });
  });

  it('fails unknown tool requests without invoking the executor', async () => {
    const unknownToolId = '00000000-0000-4000-8000-000000000999';
    const llm = new SequenceLlmProvider([
      `{"type":"tool_request","toolId":"${unknownToolId}","arguments":{"target":"api"}}`,
    ]);
    const tools = new RecordingToolExecutor();
    const workflow = new LangGraphAgentWorkflow({
      llm,
      toolCatalog: [diagnoseLogTool],
      tools,
    });

    const result = await workflow.run({
      input: 'diagnose api log',
      tenantId,
    });

    expect(tools.invocations).toHaveLength(0);
    expect(result).toMatchObject({
      completionReason: 'failed',
      finalResponse: `Unknown or unavailable tool requested: ${unknownToolId}`,
    });
  });
});
