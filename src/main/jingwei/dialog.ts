import {
  type GraphAnswer, type GraphQuestion, GraphVersion, JingweiError,
} from '../../shared/jingwei/constants';
import type { JingweiMcp } from './mcp';
import { JingweiFailure, type JingweiSession } from './session';

const ContextLifetime = 30 * 60_000;

/** One explicit graph dialog per desktop. No identifiers are returned to the renderer. */
export class GraphDialog {
  private sequence = 0;
  private pending = false;
  private previous?: { id: string; ontology: string; version: GraphVersion; generation: number; until: number };

  constructor(private readonly login: JingweiSession, private readonly client: JingweiMcp) {
    login.signal.addEventListener('abort', () => this.reset(), { once: true });
  }

  reset(): void {
    this.previous = undefined;
    this.sequence++;
  }

  async ask(input: GraphQuestion): Promise<GraphAnswer> {
    if (this.pending) throw new JingweiFailure(JingweiError.Busy);
    this.pending = true;
    const seq = this.sequence;
    const previous = this.previous;
    this.previous = undefined;
    try {
      const { ontology, version, question, followUp } = input;
      const generation = await this.login.ready();
      if (followUp && (!previous || previous.ontology !== ontology || previous.version !== version
        || previous.generation !== generation || previous.until <= Date.now())) {
        throw new JingweiFailure(JingweiError.Context);
      }
      const { answer, next, generation: used } = await this.client.ask({
        ontology, version, question, ...(followUp && previous ? { contextId: previous.id } : {}),
      }, generation);
      if (seq !== this.sequence) throw new JingweiFailure(JingweiError.Context);
      if (next && used === this.login.generation) {
        this.previous = { id: next, ontology, version, generation: used, until: Date.now() + ContextLifetime };
      }
      return { ...answer, canFollowUp: !!this.previous };
    } finally { this.pending = false; }
  }
}
