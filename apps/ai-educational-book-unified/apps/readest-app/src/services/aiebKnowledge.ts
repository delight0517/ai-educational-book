import { invoke } from '@tauri-apps/api/core';
import { isTauriAppPlatform } from '@/services/environment';

export const AIEB_KNOWLEDGE_API_VERSION = 1 as const;

export type CodeStage = 'capture' | 'organize' | 'distill' | 'express';
export type ParaBucket = 'Projects' | 'Areas' | 'Resources' | 'Archives';
export type LinkOrigin = 'manual' | 'local' | 'ai';
export type WorkflowMode = 'code_para' | 'zettelkasten' | 'custom';
export type LinkProviderPreference = 'local_only' | 'connected_assistant' | 'manual_only';

export type SourceCitation = {
  label: string;
  uri?: string | null;
  locator?: string | null;
};

export type KnowledgeCard = {
  id: string;
  title: string;
  bucket: ParaBucket;
  stage: CodeStage;
  source: SourceCitation;
  body: string;
  keywords: string[];
  distilledSummaries: string[];
  createdAtMs: number;
  updatedAtMs: number;
};

export type KnowledgeEdge = {
  id: string;
  fromId: string;
  toId: string;
  reason: string;
  bridge: string;
  origin: LinkOrigin;
  createdAtMs: number;
};

export type FeatureModuleConfig = {
  id: string;
  contractVersion: number;
  enabled: boolean;
  settings: Record<string, unknown>;
};

export type WorkflowProfile = {
  id: string;
  name: string;
  contractVersion: number;
  mode: WorkflowMode;
  codeOrder: CodeStage[];
  paraOrder: ParaBucket[];
  linkProvider: LinkProviderPreference;
  modules: FeatureModuleConfig[];
  presentationTokens: Record<string, string>;
};

export type KnowledgeDraft = {
  cardIds: string[];
  text: string;
};

export type KnowledgeWorkspace = {
  apiVersion: number;
  schemaVersion: number;
  generation: number;
  profile: WorkflowProfile;
  cards: KnowledgeCard[];
  links: KnowledgeEdge[];
  draft: KnowledgeDraft;
};

export type NewKnowledgeCard = {
  title: string;
  bucket: ParaBucket;
  source: SourceCitation;
  body: string;
  keywords: string[];
};

export type LegacyNavigatorThought = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  source: string;
  createdAtMs: number;
};

export type LegacyNavigatorConnection = {
  fromId: string;
  toId: string;
  reason: string;
  bridge: string;
  kind: 'sample' | 'manual' | 'ai' | 'local';
};

export type LegacyNavigatorSnapshot = {
  thoughts: LegacyNavigatorThought[];
  connections: LegacyNavigatorConnection[];
  draftIds: string[];
  draftText: string;
};

export type KnowledgeCardUpdate = {
  cardId: string;
  title?: string;
  bucket?: ParaBucket;
  source?: SourceCitation;
  body?: string;
  keywords?: string[];
};

export type NewKnowledgeLink = {
  fromId: string;
  toId: string;
  reason: string;
  bridge?: string;
  origin: LinkOrigin;
};

export type LinkSuggestion = {
  targetId: string;
  targetTitle: string;
  reason: string;
  bridge: string;
  sharedTerms: string[];
};

export type ExportReceipt = {
  path: string;
  cardCount: number;
};

const requireNative = () => {
  if (!isTauriAppPlatform()) {
    throw new Error('The Rust knowledge vault is available in the AIEB desktop app.');
  }
};

/**
 * Returns null on web so the caller can keep its browser-backed draft state.
 * AIEB desktop mutations always go through the versioned Rust command surface.
 */
export async function loadNativeKnowledgeWorkspace(): Promise<KnowledgeWorkspace | null> {
  if (!isTauriAppPlatform()) return null;
  const workspace = await invoke<KnowledgeWorkspace>('aieb_knowledge_get_workspace');
  if (workspace.apiVersion !== AIEB_KNOWLEDGE_API_VERSION) {
    throw new Error('Unsupported AIEB knowledge API version: ' + workspace.apiVersion);
  }
  return workspace;
}

export async function migrateLegacyNavigatorState(
  expectedGeneration: number,
  migrationKey: string,
  snapshot: LegacyNavigatorSnapshot,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_migrate_legacy_navigator', {
    expectedGeneration,
    migrationKey,
    snapshot,
  });
}

export async function captureKnowledgeCard(
  expectedGeneration: number,
  input: NewKnowledgeCard,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_capture', { expectedGeneration, input });
}

export async function deleteKnowledgeCard(
  expectedGeneration: number,
  cardId: string,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_delete_card', { expectedGeneration, cardId });
}

export async function updateKnowledgeCard(
  expectedGeneration: number,
  update: KnowledgeCardUpdate,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_update_card', { expectedGeneration, update });
}

export async function distillKnowledgeCard(
  expectedGeneration: number,
  cardId: string,
  summary: string,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_distill', { expectedGeneration, cardId, summary });
}

export async function addKnowledgeLink(
  expectedGeneration: number,
  input: NewKnowledgeLink,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_add_link', { expectedGeneration, input });
}

export async function saveKnowledgeDraft(
  expectedGeneration: number,
  draft: KnowledgeDraft,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_set_draft', { expectedGeneration, draft });
}

export async function suggestLocalKnowledgeLinks(cardId: string, limit = 6): Promise<LinkSuggestion[]> {
  requireNative();
  return invoke('aieb_knowledge_local_suggestions', { cardId, limit });
}

export async function applyKnowledgeProfile(
  expectedGeneration: number,
  profile: WorkflowProfile,
): Promise<KnowledgeWorkspace> {
  requireNative();
  return invoke('aieb_knowledge_set_profile', { expectedGeneration, profile });
}

export async function exportKnowledgeDraft(
  title: string,
  cardIds: string[],
  draftText: string,
): Promise<ExportReceipt> {
  requireNative();
  return invoke('aieb_knowledge_export_draft', { title, cardIds, draftText });
}

export const isNativeKnowledgeVaultAvailable = () => isTauriAppPlatform();



