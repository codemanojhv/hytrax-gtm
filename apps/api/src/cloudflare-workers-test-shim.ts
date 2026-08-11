export class WorkflowEntrypoint<_Environment = unknown, _Parameters = unknown> {
  constructor(
    readonly env: _Environment,
    readonly ctx: unknown,
  ) {}
}
