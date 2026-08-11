import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

export type HyperdriveConnection = {
  connectionString: string;
};

/**
 * Creates the production LangGraph checkpointer from a Hyperdrive binding.
 * Call `setup()` once during an explicit migration/deployment step, not for
 * every request. The graph itself never stores provider secrets in state.
 */
export function createPostgresCheckpointer(database: HyperdriveConnection) {
  return PostgresSaver.fromConnString(database.connectionString, {
    schema: "langgraph",
  });
}
