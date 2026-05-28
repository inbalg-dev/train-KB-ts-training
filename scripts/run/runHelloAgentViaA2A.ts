/**
 * scripts/runHelloAgentViaA2A.ts.
 *
 * End-to-end A2A walkthrough — every hop crosses a real JSON-RPC
 * envelope:
 *
 * 1. The demo client calls `tasks/create` against the runtime's
 *    `/jsonrpc` endpoint (via `app.inject`). The runtime persists a
 *    fresh task, returns the envelope immediately, and schedules the
 *    orchestrator in the background.
 * 2. The orchestrator's `agent_runner` node dispatches to
 *    `hello_agent` through {@link A2AHelloAgentOrchestrationService},
 *    which issues a SECOND `hello/say` JSON-RPC call against the same
 *    runtime — proving that "orchestrator -> agent" is now A2A and
 *    not an in-process method call.
 * 3. The demo client polls `tasks/get` until the task transitions to
 *    `completed`, then prints the orchestrator output.
 *
 * Run with `npm run run:hello-agent-a2a`. Exits 0 on success.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import { InMemoryTaskRepository } from '@adapters/index.js';
import { HelloAgentService, buildA2AHelloAgentOrchestrationEntry } from '@/agents/hello_agent/index.js';
import { createAgentRegistry } from '@/agents/index.js';
import {
  OrchestratorEntryPoint,
  type OrchestrationLlmMessage,
  type OrchestrationLlmProvider,
} from '@orchestration/index.js';
import type { ProtocolJsonRpcFailure, ProtocolJsonRpcRequest, ProtocolJsonRpcSuccess } from '@protocols/index.js';
import {
  TaskService,
  createCompositeRegistry,
  createRuntimeApp,
  createTasksRegistry,
  type TaskExecutor,
  type TaskGetResult,
  type TaskRecord,
} from '@runtime/index.js';

import { isMain } from '../lib/scriptHarness.js';

const TENANT_ID = '11111111-1111-4111-1111-111111111111';
const PRINCIPAL_ID = '22222222-2222-4222-2222-222222222222';
const BEARER = 'demo-bearer-token';

class HelloPlannerLlm implements OrchestrationLlmProvider {
  readonly #plannerInputForAgent: string;

  public constructor(plannerInputForAgent: string) {
    this.#plannerInputForAgent = plannerInputForAgent;
  }

  public invoke(messages: readonly OrchestrationLlmMessage[]): Promise<string> {
    const system = messages.find((m) => m.role === 'system')?.content ?? '';
    if (system.toLowerCase().includes('evaluate whether')) {
      return Promise.resolve('SUFFICIENT');
    }
    return Promise.resolve(JSON.stringify({ steps: [{ agent: 'hello_agent', input: this.#plannerInputForAgent }] }));
  }
}

function header(title: string): void {
  console.log('');
  console.log('='.repeat(76));
  console.log(`  ${title}`);
  console.log('='.repeat(76));
}

function subheader(title: string): void {
  console.log('');
  console.log(`-- ${title} --`);
}

interface A2AClient {
  readonly call: (request: ProtocolJsonRpcRequest) => Promise<ProtocolJsonRpcSuccess | ProtocolJsonRpcFailure>;
}

/**
 * Runs the A2A walkthrough end-to-end.
 *
 * @returns Aggregate report used by the script-contract tests.
 */
export async function runHelloAgentViaA2A(): Promise<{
  readonly message: 'hello-agent-a2a-ok';
  readonly taskId: string;
  readonly state: string;
  readonly output: string | undefined;
}> {
  header('A2A end-to-end walkthrough — caller -> tasks/create -> orchestrator -> hello/say');

  // ----- 1. Wire the runtime: agents registry + tasks registry on /jsonrpc -----
  const helloAgent = new HelloAgentService();
  const agentRegistry = createAgentRegistry({ helloAgent });

  const taskRepository = new InMemoryTaskRepository();

  let orchestrator: OrchestratorEntryPoint | undefined;
  const executor: TaskExecutor = async (ctx) => {
    if (orchestrator === undefined) {
      throw new Error('orchestrator not wired yet');
    }
    const userInput = typeof ctx.params['userInput'] === 'string' ? ctx.params['userInput'] : ctx.title;
    const result = await orchestrator.invoke({
      sessionId: ctx.taskId,
      userInput,
      tenantId: ctx.tenantId,
    });
    return result.output;
  };
  const taskService = new TaskService({
    repository: taskRepository,
    executor,
  });
  const tasksRegistry = createTasksRegistry({ taskService });
  const composite = createCompositeRegistry([agentRegistry, tasksRegistry]);

  const app = await createRuntimeApp({
    agentCard: {
      authentication: { type: 'bearer' },
      capabilities: ['tasks', 'hello-greet'],
      contracts: ['tasks/create', 'tasks/get', 'hello/say', 'hello/status'],
      skills: [{ id: 'hello-greet', name: 'Hello Greeter' }],
    },
    agentRegistry: composite,
    bearerAuthenticator: (authorization) => {
      if (authorization !== `Bearer ${BEARER}`) {
        throw new Error('invalid bearer token');
      }
      return { id: PRINCIPAL_ID, tenantId: TENANT_ID, roles: ['operator'] };
    },
    bundleHash: 'a2a-walkthrough-fixture',
    runtimeReady: true,
  });

  try {
    // ----- 2. Build the A2A transport (app.inject) the orchestrator will use -----
    const a2aClient: A2AClient = {
      call: async (request) => {
        const response = await app.inject({
          method: 'POST',
          url: '/jsonrpc',
          headers: {
            authorization: `Bearer ${BEARER}`,
            'content-type': 'application/json',
          },
          payload: JSON.stringify(request),
        });
        return response.json();
      },
    };

    // ----- 3. Build the orchestrator with the A2A hello-agent client -----
    const plannerInputForAgent = 'greet enthusiastically to Ada Lovelace';
    const helloEntry = buildA2AHelloAgentOrchestrationEntry({
      tenantId: TENANT_ID,
      transport: (request) => a2aClient.call(request),
      clientName: 'orchestrator',
    });
    orchestrator = new OrchestratorEntryPoint({
      agents: [helloEntry],
      llmProvider: new HelloPlannerLlm(plannerInputForAgent),
    });

    subheader('Step 1: external caller -> POST /jsonrpc method=tasks/create');
    const userRequest = 'please welcome Ada Lovelace with energy';
    const createRequest: ProtocolJsonRpcRequest = {
      jsonrpc: '2.0',
      id: 'create-1',
      method: 'tasks/create',
      params: {
        tenantId: TENANT_ID,
        principalId: PRINCIPAL_ID,
        title: userRequest,
        kind: 'orchestrator-invoke',
        params: { userInput: userRequest },
      },
    };
    console.log(`[caller->runtime] request=${JSON.stringify(createRequest)}`);
    const createResponse = await a2aClient.call(createRequest);
    console.log(`[caller<-runtime] response=${JSON.stringify(createResponse)}`);
    if (!('result' in createResponse)) {
      throw new Error(`tasks/create failed: ${createResponse.error.message}`);
    }
    const created = createResponse.result as TaskRecord;
    if (created.state !== 'created') {
      throw new Error(`tasks/create returned unexpected state: ${created.state}`);
    }

    subheader('Step 2: orchestrator runs in background, dispatches hello/say over A2A');

    let finalState: TaskGetResult | undefined;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      await sleep(50);
      const getRequest: ProtocolJsonRpcRequest = {
        jsonrpc: '2.0',
        id: `get-${attempt}`,
        method: 'tasks/get',
        params: { tenantId: TENANT_ID, taskId: created.taskId },
      };
      const getResponse = await a2aClient.call(getRequest);
      if (!('result' in getResponse)) {
        throw new Error(`tasks/get failed: ${getResponse.error.message}`);
      }
      const got = getResponse.result as TaskGetResult;
      if (got.task.state === 'completed' || got.task.state === 'failed') {
        finalState = got;
        break;
      }
    }

    if (finalState === undefined) {
      throw new Error('task did not reach a terminal state within the polling window');
    }

    subheader('Step 3: external caller -> POST /jsonrpc method=tasks/get (final)');
    const finalGetRequest: ProtocolJsonRpcRequest = {
      jsonrpc: '2.0',
      id: 'get-final',
      method: 'tasks/get',
      params: { tenantId: TENANT_ID, taskId: created.taskId },
    };
    console.log(`[caller->runtime] request=${JSON.stringify(finalGetRequest)}`);
    const finalResponse = await a2aClient.call(finalGetRequest);
    console.log(`[caller<-runtime] response=${JSON.stringify(finalResponse)}`);

    if (finalState.task.state !== 'completed') {
      throw new Error(
        `task did not complete successfully: state=${finalState.task.state}, error=${finalState.result?.error ?? 'unknown'}`,
      );
    }

    header('Summary');
    console.log(
      JSON.stringify(
        {
          taskId: finalState.task.taskId,
          state: finalState.task.state,
          orchestratorOutput: finalState.result?.output,
        },
        null,
        2,
      ),
    );

    return {
      message: 'hello-agent-a2a-ok',
      taskId: finalState.task.taskId,
      state: finalState.task.state,
      output: finalState.result?.output,
    };
  } finally {
    await app.close();
  }
}

if (isMain(import.meta.url)) {
  const result = await runHelloAgentViaA2A().catch((error: unknown) => {
    console.error('walkthrough error:', error);
    process.exitCode = 1;
    return undefined;
  });
  if (result !== undefined) {
    console.log('');
    console.log(`# ${result.message}`);
  }
}
