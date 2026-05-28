# echo_agent — tools

The `echo_agent` does not reach outside the process; this folder
exists only to satisfy the strict agent skeleton and exports an
empty `ECHO_AGENT_TOOL_NAMES` constant.

Future external surfaces (e.g. a streaming text-transform service)
would each get their own module here, one per surface, following the
same convention as `hello_agent/tools/`.
