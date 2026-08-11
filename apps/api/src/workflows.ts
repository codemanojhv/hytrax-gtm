import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import { runSiteIntelligence } from "@hytrax/graph";

export type SiteIntelligenceParams = {
  runId: string;
  url: string;
};

type WorkflowEnv = Record<string, never>;

export class SiteIntelligenceWorkflow extends WorkflowEntrypoint<
  WorkflowEnv,
  SiteIntelligenceParams
> {
  async run(event: WorkflowEvent<SiteIntelligenceParams>, step: WorkflowStep) {
    return step.do("fetch-and-extract-site", async () =>
      runSiteIntelligence(event.payload.url),
    );
  }
}
