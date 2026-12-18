export const JingweiIpc = {
  Configure: 'jingwei:configure',
  Local: 'jingwei:local',
  Defaults: 'jingwei:defaults',
  SignIn: 'jingwei:sign-in',
  Account: 'jingwei:account',
  SignOut: 'jingwei:sign-out',
  Check: 'jingwei:check',
  Ontologies: 'jingwei:ontologies',
  Ask: 'jingwei:ask',
  Reset: 'jingwei:reset',
} as const;

export const JingweiError = {
  Configuration: 'jingweiConfigRequired',
  Save: 'jingweiSaveFailed',
  Address: 'jingweiInvalidAddress',
  Credentials: 'jingweiInvalidCredentials',
  Unavailable: 'jingweiUnavailable',
  Locked: 'jingweiLocked',
  Expired: 'jingweiExpired',
  Denied: 'jingweiDenied',
  Protocol: 'jingweiProtocolError',
  Missing: 'jingweiMissingTool',
  Busy: 'jingweiBusy',
  InvalidQuestion: 'jingweiInvalidQuestion',
  NoOntology: 'jingweiNoOntology',
  Context: 'jingweiContext',
  Truncated: 'jingweiTruncated',
  Overloaded: 'jingweiOverloaded',
  NotFound: 'jingweiNotFound',
  Timeout: 'jingweiTimeout',
} as const;
export type JingweiError = typeof JingweiError[keyof typeof JingweiError];

export interface JingweiSettings {
  baseUrl: string;
  mcpUrl: string;
}

export interface JingweiLoginInput {
  account: string;
  password: string;
}

export interface JingweiProfile extends JingweiSettings {
  account: string;
}

export type JingweiResult = { ok: true } | { ok: false; error: JingweiError };
export interface JingweiDesktop {
  account(): Promise<JingweiProfile | null>;
  signOut(): Promise<void>;
  check(): Promise<JingweiResult>;
  ontologies(): Promise<GraphResult<Ontology[]>>;
  ask(input: GraphQuestion): Promise<GraphResult<GraphAnswer>>;
  reset(): Promise<void>;
}

export interface JingweiLoginApi {
  defaults(): Promise<JingweiSettings & { expired: boolean }>;
  configure(settings: JingweiSettings): Promise<GraphResult<JingweiSettings>>;
  local(): Promise<JingweiResult>;
  signIn(input: JingweiLoginInput): Promise<JingweiResult>;
}

export const JingweiTool = 'ask_graph';
export const JingweiServer = 'OpenMetadata';
export const JingweiRegistryId = 'openmetadata';

export const GraphVersion = { Published: 'published', Draft: 'draft' } as const;
export type GraphVersion = typeof GraphVersion[keyof typeof GraphVersion];
export const GraphTimeout = 325_000;
export const QuestionLimit = 1200;
export const isOntologyId = (id: unknown): id is string => typeof id === 'string'
  && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export type GraphResult<T> = { ok: true; value: T } | { ok: false; error: JingweiError };
export interface Ontology { id: string; name: string; published: boolean }
export interface GraphQuestion { ontology: string; version: GraphVersion; question: string; followUp: boolean }
export interface GraphAnswer {
  reply: string;
  canFollowUp: boolean;
  result?: { headers: string[]; rows: string[][]; context?: string; note?: string };
}
