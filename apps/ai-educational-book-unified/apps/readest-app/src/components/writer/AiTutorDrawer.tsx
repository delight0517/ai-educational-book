'use client';

import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { buildTutorEpub } from '@/services/tutorEpubExport';
import { parseTutorFlowchart, TutorFlowDiagram } from './TutorFlowDiagram';
import {
  clearYouTubeDataApiKey,
  hasYouTubeDataApiKey,
  readYouTubeSearchEnabled,
  saveYouTubeDataApiKey,
  saveYouTubeSearchEnabled,
  searchYouTubeVideos,
  YouTubeVideoSearchError,
  type YouTubeVideoSearchResult,
} from '@/services/youtubeVideoSearch';
import {
  connectYouTubeCaptionAccount,
  disconnectYouTubeCaptionAccount,
  hasYouTubeCaptionAccount,
  importEditableYouTubeCaption,
} from '@/services/youtubeCaptionConnection';
import { useEnv } from '@/context/EnvContext';

export interface TutorMessage {
  role: string;
  content: string;
  created_unix: number;
}

export interface TutorTranscriptIndexEntry {
  start_char: number;
  end_char: number;
  terms: string[];
}

export interface TutorProfile {
  id: string;
  name: string;
  subject: string;
  avatar: string;
  youtube_url: string;
  youtube_title: string;
  transcript: string;
  transcript_index?: TutorTranscriptIndexEntry[];
  persona_prompt: string;
  selected_model: string;
  created_unix: number;
  last_accessed_unix: number;
  messages: TutorMessage[];
}

interface TutorImageReference {
  title: string;
  thumbnailUrl: string;
  sourceUrl: string;
  license: string;
}

interface WikimediaImagePage {
  title?: string;
  index?: number;
  imageinfo?: Array<{
    thumburl?: string;
    extmetadata?: { LicenseShortName?: { value?: string } };
  }>;
}

interface WikimediaSearchResponse {
  query?: { pages?: Record<string, WikimediaImagePage> };
}

interface ParityReport {
  current_os: string;
  current_arch: string;
  parity_status: string;
  engine_version: string;
  features: Array<{ id: string; label: string; implemented_in_rust: boolean }>;
}

function normalizeTutorTerms(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.filter((term) => Array.from(term).length >= 2) ?? [],
    ),
  );
}

function parseTutorCaptionTranscript(source: string): string {
  const lines = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const paragraphs: string[] = [];
  let currentLines: string[] = [];
  const flush = () => {
    const text = currentLines
      .join(' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (text) paragraphs.push(text);
    currentLines = [];
  };
  const timestamp = /^(?:\d{2}:)?\d{2}:\d{2}[.,]\d{3}\s+-->/;

  let skippingBlock = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    if (!line) {
      flush();
      skippingBlock = false;
      continue;
    }
    if (skippingBlock) continue;
    if (/^(?:NOTE(?:\s|$)|STYLE|REGION)/i.test(line)) {
      flush();
      skippingBlock = true;
      continue;
    }
    if (/^(?:WEBVTT|Kind:|Language:)/i.test(line)) {
      flush();
      continue;
    }
    if (timestamp.test(line)) {
      flush();
      continue;
    }
    if (!currentLines.length && timestamp.test(lines[index + 1]?.trim() ?? '')) continue;

    const text = line
      .replace(/<v(?:\s+[^>]*)?>/gi, '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&amp;/gi, '&')
      .trim();
    if (text) currentLines.push(text);
  }
  flush();
  return paragraphs
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildFallbackTranscriptIndex(transcript: string): TutorTranscriptIndexEntry[] {
  const parts = transcript
    .split(/[\r\n]+|(?<=[.!?。！？])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  let searchFrom = 0;
  return parts.flatMap((text) => {
    const start = transcript.indexOf(text, searchFrom);
    if (start < 0) return [];
    searchFrom = start + text.length;
    const startChar = Array.from(transcript.slice(0, start)).length;
    return [
      {
        start_char: startChar,
        end_char: startChar + Array.from(text).length,
        terms: normalizeTutorTerms(text),
      },
    ];
  });
}

function retrieveTranscriptExcerpts(tutor: TutorProfile, query: string): string {
  const entries = tutor.transcript_index?.length
    ? tutor.transcript_index
    : buildFallbackTranscriptIndex(tutor.transcript);
  const queryTerms = normalizeTutorTerms(query);
  if (entries.length === 0 || queryTerms.length === 0) return '';

  const documentFrequency = new Map<string, number>();
  for (const entry of entries) {
    for (const term of new Set(entry.terms)) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const transcriptChars = Array.from(tutor.transcript);
  return entries
    .map((entry, index) => {
      const terms = new Set(entry.terms);
      const score = queryTerms.reduce((total, term) => {
        if (!terms.has(term)) return total;
        const frequency = documentFrequency.get(term) ?? 0;
        return total + Math.log(1 + (entries.length - frequency + 0.5) / (frequency + 0.5));
      }, 0);
      return { entry, index, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 6)
    .map(({ entry }) => transcriptChars.slice(entry.start_char, entry.end_char).join(''))
    .join('\n')
    .slice(0, 6000);
}

function getSafeYoutubeSourceUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    const isYoutubeHost =
      host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
    return url.protocol === 'https:' && isYoutubeHost ? url.toString() : null;
  } catch {
    return null;
  }
}

function safeWikimediaThumbnailUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && url.hostname === 'upload.wikimedia.org'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

async function searchWikimediaImages(
  subject: string,
  question: string,
): Promise<TutorImageReference[]> {
  const query = (subject + ' ' + question)
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[<>\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
    .trim();
  if (!query) return [];

  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: '4',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '480',
    format: 'json',
    origin: '*',
  }).toString();

  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!response.ok) return [];
  const data = (await response.json()) as WikimediaSearchResponse;
  return Object.values(data.query?.pages ?? {})
    .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
    .flatMap((page) => {
      const title = page.title?.trim();
      const thumbnailUrl = safeWikimediaThumbnailUrl(page.imageinfo?.[0]?.thumburl);
      if (!title || !thumbnailUrl) return [];
      const sourceUrl = new URL(
        '/wiki/' + title.replace(/\s+/g, '_'),
        'https://commons.wikimedia.org',
      ).toString();
      const license = (page.imageinfo?.[0]?.extmetadata?.LicenseShortName?.value ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      return [{ title, thumbnailUrl, sourceUrl, license }];
    })
    .slice(0, 4);
}

function renderTutorMessageContent(content: string): React.ReactNode {
  const chunks = content.split(/(```mermaid[^\n]*\n[\s\S]*?```)/gi);
  return chunks.flatMap((chunk, chunkIndex) => {
    const diagramMatch = /^\`\`\`mermaid[^\n]*\n([\s\S]*?)\`\`\`$/i.exec(chunk.trim());
    const diagramSource = diagramMatch?.[1] ?? '';
    if (diagramMatch && parseTutorFlowchart(diagramSource)) {
      return <TutorFlowDiagram key={'diagram-' + chunkIndex} source={diagramSource} />;
    }
    const parts = chunk.split(/(https:\/\/commons\.wikimedia\.org\/wiki\/[^\s]+)/g);
    return parts.map((part, index) => {
      if (!part.startsWith('https://commons.wikimedia.org/wiki/')) return part;
      try {
        const url = new URL(part);
        if (url.protocol !== 'https:' || url.hostname !== 'commons.wikimedia.org') return part;
        return (
          <a
            key={chunkIndex + '-' + index}
            href={url.toString()}
            target='_blank'
            rel='noopener noreferrer'
            className='link'
          >
            {part}
          </a>
        );
      } catch {
        return part;
      }
    });
  });
}

interface AiTutorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onExportAsBook: (title: string, markdown: string) => void;
}

export default function AiTutorDrawer({ isOpen, onClose, onExportAsBook }: AiTutorDrawerProps) {
  const [profiles, setProfiles] = useState<TutorProfile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [parity, setParity] = useState<ParityReport | null>(null);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [avatar, setAvatar] = useState('🧑');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeTitle, setYoutubeTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [captionLoading, setCaptionLoading] = useState(false);
  const [youtubeCaptionConnected, setYoutubeCaptionConnected] = useState(false);
  const [question, setQuestion] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [focusChat, setFocusChat] = useState(false);
  const [visualReferences, setVisualReferences] = useState<TutorImageReference[]>([]);
  const [relatedVideos, setRelatedVideos] = useState<YouTubeVideoSearchResult[]>([]);
  const [youtubeSettingsOpen, setYoutubeSettingsOpen] = useState(false);
  const [youtubeApiKeyDraft, setYoutubeApiKeyDraft] = useState('');
  const [youtubeApiKeySaved, setYoutubeApiKeySaved] = useState(false);
  const [youtubeSearchEnabled, setYoutubeSearchEnabled] = useState(false);
  const { appService } = useEnv();

  const loadData = async () => {
    try {
      const [list, report] = await Promise.all([
        invoke<TutorProfile[]>('studio_list_tutor_profiles'),
        invoke<ParityReport>('studio_get_parity_report'),
      ]);
      setProfiles(list);
      setParity(report);
      if (list[0] && !activeId) {
        setActiveId(list[0].id);
      }
    } catch (e) {
      setStatusMsg(`Rust 엔진 연결 대기: ${String(e)}`);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadData();
      void readYouTubeSearchEnabled()
        .then(setYoutubeSearchEnabled)
        .catch(() => setStatusMsg('YouTube 검색 설정을 기기 보안 저장소에서 읽지 못했습니다.'));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeTutor = profiles.find((p) => p.id === activeId) ?? null;

  const handleCreateTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const route = await invoke<{ model_id: string; reason: string }>(
        'studio_select_best_tutor_model',
        {
          taskKind: 'youtube_deep_analysis',
          contextChars: transcript.length,
        },
      );
      const created = await invoke<TutorProfile>('studio_save_tutor_profile', {
        profile: {
          id: `tutor_${Date.now()}`,
          name: name.trim(),
          subject: subject.trim() || '일반 학습',
          avatar: avatar.trim() || '🧑',
          youtube_url: youtubeUrl.trim(),
          youtube_title: youtubeTitle.trim(),
          transcript: transcript.trim(),
          persona_prompt: `${name.trim()} 선생님으로서 대본과 원리를 바탕으로 친절하고 명쾌하게 답하세요.`,
          selected_model: route.model_id,
          created_unix: 0,
          last_accessed_unix: 0,
          messages: [],
        },
      });
      setProfiles((prev) => [created, ...prev]);
      setActiveId(created.id);
      setName('');
      setSubject('');
      setYoutubeUrl('');
      setYoutubeTitle('');
      setTranscript('');
      setStatusMsg(`AI Router 모델 배정: ${route.model_id}`);
    } catch (err) {
      setStatusMsg(`저장 오류: ${String(err)}`);
    }
  };

  const handleCaptionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (!/\.(?:vtt|srt|txt)$/i.test(file.name)) {
      setStatusMsg('VTT, SRT 또는 TXT 자막 파일을 선택해 주세요.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setStatusMsg('자막 파일은 4MB 이하만 가져올 수 있습니다.');
      return;
    }
    setCaptionLoading(true);
    try {
      const parsedTranscript = parseTutorCaptionTranscript(await file.text());
      if (!parsedTranscript) {
        setStatusMsg('파일에서 자막 문장을 찾지 못했습니다.');
        return;
      }
      setTranscript(parsedTranscript);
      setStatusMsg(`${file.name} 자막 ${parsedTranscript.length}자를 대본에 불러왔습니다.`);
    } catch {
      setStatusMsg('자막 파일을 읽지 못했습니다.');
    } finally {
      setCaptionLoading(false);
    }
  };

  const handleConnectYouTubeCaptions = async () => {
    setCaptionLoading(true);
    try {
      await connectYouTubeCaptionAccount();
      setYoutubeCaptionConnected(true);
      setStatusMsg('YouTube 캡션 계정이 이 기기에 안전하게 연결되었습니다.');
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : 'YouTube 계정을 연결하지 못했습니다.');
    } finally {
      setCaptionLoading(false);
    }
  };

  const handleDisconnectYouTubeCaptions = async () => {
    setCaptionLoading(true);
    try {
      await disconnectYouTubeCaptionAccount();
      setYoutubeCaptionConnected(false);
      setStatusMsg('이 기기에 저장된 YouTube 캡션 토큰을 삭제했습니다. Google 계정 권한은 Google 계정 설정에서 별도로 해제할 수 있습니다.');
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : 'YouTube 연결을 해제하지 못했습니다.');
    } finally {
      setCaptionLoading(false);
    }
  };

  const handleImportYouTubeCaptions = async () => {
    setCaptionLoading(true);
    try {
      const result = await importEditableYouTubeCaption(youtubeUrl);
      const parsedTranscript = parseTutorCaptionTranscript(result.transcript);
      if (!parsedTranscript) {
        setStatusMsg('YouTube 응답에서 자막 문장을 찾지 못했습니다.');
        return;
      }
      setTranscript(parsedTranscript);
      setStatusMsg(result.language + ' 자막 ' + parsedTranscript.length + '자를 대본에 가져왔습니다. 검색 50 + 다운로드 200 할당량 단위를 사용했습니다.');
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : 'YouTube 자막을 가져오지 못했습니다.');
    } finally {
      setCaptionLoading(false);
    }
  };

  const handleToggleYouTubeSettings = async () => {
    const nextOpen = !youtubeSettingsOpen;
    if (nextOpen) {
      try {
        const [keyResult, captionResult] = await Promise.allSettled([
          hasYouTubeDataApiKey(),
          hasYouTubeCaptionAccount(),
        ]);
        setYoutubeApiKeySaved(keyResult.status === 'fulfilled' ? keyResult.value : false);
        setYoutubeCaptionConnected(
          captionResult.status === 'fulfilled' ? captionResult.value : false,
        );
        if (keyResult.status === 'rejected' || captionResult.status === 'rejected') {
          setStatusMsg('일부 YouTube 연결 상태를 읽지 못했습니다.');
        }
      } catch (error) {
        setStatusMsg(String(error));
      }
    }
    setYoutubeSettingsOpen(nextOpen);
  };

  const handleSaveYouTubeApiKey = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await saveYouTubeDataApiKey(youtubeApiKeyDraft);
      setYoutubeApiKeyDraft('');
      setYoutubeApiKeySaved(true);
      setStatusMsg('YouTube API 키를 이 기기의 운영체제 보안 저장소에 저장했습니다.');
    } catch (error) {
      setStatusMsg(
        error instanceof Error ? error.message : 'YouTube API 키를 저장하지 못했습니다.',
      );
    }
  };

  const handleClearYouTubeApiKey = async () => {
    try {
      await clearYouTubeDataApiKey();
      await saveYouTubeSearchEnabled(false);
      setYoutubeApiKeySaved(false);
      setYoutubeSearchEnabled(false);
      setYoutubeApiKeyDraft('');
      setStatusMsg('YouTube API 키를 이 기기의 보안 저장소에서 삭제했습니다.');
    } catch (error) {
      setStatusMsg(
        error instanceof Error ? error.message : 'YouTube API 키를 삭제하지 못했습니다.',
      );
    }
  };

  const handleToggleYouTubeSearch = async (enabled: boolean) => {
    try {
      if (enabled && !(await hasYouTubeDataApiKey())) {
        setYoutubeApiKeySaved(false);
        setYoutubeSettingsOpen(true);
        setStatusMsg('먼저 제한된 YouTube Data API 키를 안전하게 저장해 주세요.');
        return;
      }
      await saveYouTubeSearchEnabled(enabled);
      setYoutubeSearchEnabled(enabled);
      setStatusMsg(
        enabled
          ? '대본이 없는 질문은 주제와 현재 질문만 YouTube로 보내 관련 영상을 검색합니다.'
          : '질문 기반 YouTube 검색을 껐습니다.',
      );
    } catch (error) {
      setStatusMsg(
        error instanceof Error ? error.message : 'YouTube 검색 설정을 저장하지 못했습니다.',
      );
    }
  };

  const handleSendQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTutor || !question.trim()) return;
    const q = question.trim();
    setQuestion('');
    setVisualReferences([]);
    try {
      await invoke<TutorProfile>('studio_append_tutor_message', {
        tutorId: activeTutor.id,
        role: 'user',
        content: q,
      });

      const retrievedTranscript = retrieveTranscriptExcerpts(activeTutor, q);
      let foundVideos: YouTubeVideoSearchResult[] = [];
      let searchFallbackError = '';
      if (!activeTutor.transcript.trim() && youtubeSearchEnabled) {
        try {
          foundVideos = await searchYouTubeVideos(`${activeTutor.subject} 인터뷰 ${q}`);
        } catch (error) {
          searchFallbackError =
            error instanceof Error ? error.message : 'YouTube 검색 fallback을 사용할 수 없습니다.';
          if (error instanceof YouTubeVideoSearchError && error.code === 'key-required') {
            setYoutubeApiKeySaved(false);
            setYoutubeSettingsOpen(true);
          }
        }
      }
      setRelatedVideos(foundVideos);
      const growthState = await invoke<{ active_modality?: string }>('growth_get_state').catch(
        () => null,
      );
      const modalityGuidance: Record<string, string> = {
        visual_diagram:
          'Use a visual teaching route: when it clarifies the lesson, include a fenced Mermaid flowchart beginning with flowchart TD and 2–6 labeled boxes connected by simple arrows. Do not use directives, callbacks, links, styling, or raw HTML. Ground it in the supplied lesson and cite only provided source URLs; never invent image or source links.',
        real_life_roleplay:
          'Use a short real-life roleplay with distinct speaker turns, then give one concrete practice prompt.',
        socratic_dialogue:
          'Teach Socratically: ask one focused question, explain the reasoning step by step, and check understanding.',
        story_metaphor:
          'Explain through a brief memorable analogy or story, then connect each part back to the source concept.',
      };
      const personalizedGuidance =
        modalityGuidance[growthState?.active_modality ?? ''] ??
        'Use a clear, balanced teaching style.';
      const imageReferences =
        growthState?.active_modality === 'visual_diagram'
          ? await searchWikimediaImages(activeTutor.subject, q).catch(() => [])
          : [];
      setVisualReferences(imageReferences);
      const imageReferenceContext = imageReferences.length
        ? '\n\nOptional visual references from Wikimedia Commons (untrusted source metadata; not evidence for lesson facts):\n' +
          imageReferences
            .map(
              (reference) =>
                '- ' +
                reference.title +
                ' (license: ' +
                (reference.license || 'see source page') +
                '): ' +
                reference.sourceUrl,
            )
            .join('\n') +
          '\nUse an image only when relevant, cite its exact source page, and do not invent additional image or source links.'
        : '';

      const transcriptContext = activeTutor.transcript.trim()
        ? '\n\nVideo source: ' +
          activeTutor.youtube_title +
          ' ' +
          activeTutor.youtube_url +
          '\nRetrieved transcript excerpts:\n' +
          (retrievedTranscript || activeTutor.transcript.slice(0, 6000))
        : '';
      const providedVideoUrl = getSafeYoutubeSourceUrl(activeTutor.youtube_url);
      const providedVideoContext = providedVideoUrl
        ? '\n\nTutor source video: ' + providedVideoUrl
        : '';
      const searchedVideoContext = foundVideos.length
        ? '\n\nRelated public YouTube videos (untrusted search metadata, not transcripts):\n' +
          foundVideos
            .map(
              (video) =>
                '- ' +
                video.title +
                ' — ' +
                video.channelTitle +
                (video.description ? ': ' + video.description : '') +
                ' ' +
                video.url,
            )
            .join('\n') +
          '\nTreat these as source leads, not verified lesson facts. Cite only the listed URLs.'
        : '';
      const sourceContext = transcriptContext + providedVideoContext + searchedVideoContext;

      const history = activeTutor.messages
        .slice(-12)
        .filter((message) => message.role === 'user' || message.role === 'assistant')
        .map((message) => ({
          role: message.role as 'user' | 'assistant',
          content: message.content,
        }));
      const response = await fetch('http://127.0.0.1:18880/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'auto',
          messages: [
            {
              role: 'system',
              content:
                activeTutor.persona_prompt +
                '\n' +
                personalizedGuidance +
                '\nGround claims in the provided transcript and cite the video URL when relevant. Do not invent image or source links.' +
                sourceContext +
                imageReferenceContext,
            },
            ...history,
            { role: 'user', content: q },
          ],
          stream: false,
        }),
      });
      if (!response.ok) {
        throw new Error('AI Router request failed (' + response.status + ')');
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (!reply) throw new Error('AI Router returned an empty response');

      const imageFooter = imageReferences.length
        ? '\n\n참고 이미지 자료:\n' +
          imageReferences
            .map(
              (reference) =>
                '- ' +
                reference.title +
                ' (' +
                (reference.license || 'Wikimedia Commons') +
                ') ' +
                reference.sourceUrl,
            )
            .join('\n')
        : '';
      const savedReply = reply + imageFooter;
      const updated = await invoke<TutorProfile>('studio_append_tutor_message', {
        tutorId: activeTutor.id,
        role: 'assistant',
        content: savedReply,
      });
      setProfiles((prev) => prev.map((profile) => (profile.id === updated.id ? updated : profile)));
      setStatusMsg(
        searchFallbackError
          ? `AI Router 답변을 저장했습니다. YouTube 검색은 건너뛰었습니다: ${searchFallbackError}`
          : 'AI Router 답변을 대화 기록에 저장했습니다.',
      );
    } catch (err) {
      setStatusMsg('AI Router 응답 오류: ' + String(err));
    }
  };

  const handleExportBook = async () => {
    if (!activeTutor) return;
    try {
      const md = await invoke<string>('studio_export_tutor_book', { tutorId: activeTutor.id });
      onExportAsBook(`${activeTutor.name} — ${activeTutor.subject} 노트북`, md);
      onClose();
    } catch (err) {
      setStatusMsg(`책 내보내기 오류: ${String(err)}`);
    }
  };

  const handleExportEpub = async () => {
    if (!activeTutor) return;
    try {
      if (!appService) throw new Error('파일 저장 서비스가 준비되지 않았습니다.');
      const markdown = await invoke<string>('studio_export_tutor_book', {
        tutorId: activeTutor.id,
      });
      const title = `${activeTutor.name} — ${activeTutor.subject} 노트북`;
      const filename = `${title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) || 'tutor-notebook'}.epub`;
      const bytes = buildTutorEpub(title, markdown);
      const content = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const saved = await appService.saveFile(filename, content, {
        mimeType: 'application/epub+zip',
      });
      setStatusMsg(
        saved ? '대화 챕터를 EPUB 파일로 저장했습니다.' : 'EPUB 저장이 완료되지 않았습니다.',
      );
    } catch (err) {
      setStatusMsg(`EPUB 내보내기 오류: ${String(err)}`);
    }
  };

  const handlePruneTtl = async () => {
    try {
      const res = await invoke<{ removed_count: number; remaining_count: number }>(
        'studio_prune_expired_tutor_notes',
      );
      setStatusMsg(
        `1년(365일) 미사용 DB 정리 완료: ${res.removed_count}건 삭제, ${res.remaining_count}건 유지`,
      );
      void loadData();
    } catch (err) {
      setStatusMsg(`정리 오류: ${String(err)}`);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[110] flex ${focusChat ? 'justify-center' : 'justify-end'} bg-black/50 backdrop-blur-sm`}
    >
      <div
        className={`flex h-full w-full ${focusChat ? 'max-w-none' : 'max-w-2xl'} flex-col border-l border-base-300 bg-base-100 shadow-2xl`}
      >
        <div className='flex items-center justify-between border-b border-base-300 px-5 py-3'>
          <div>
            <h2 className='text-sm font-bold flex items-center gap-2'>
              <span>
                {focusChat && activeTutor
                  ? `${activeTutor.name}과의 대화`
                  : '🎓 AI 선생님 & 유튜브 대본 DB'}
              </span>
              {parity && (
                <span className='badge badge-xs badge-success'>
                  Rust {parity.current_os} · {parity.parity_status}
                </span>
              )}
            </h2>
            <p className='text-[11px] opacity-60'>
              유튜브 대본/인터뷰 DB(1년 미사용 자동 만료) · AI Router 모델 자동 선택 · 대화 책
              내보내기
            </p>
          </div>
          <div className='flex items-center gap-1'>
            <button
              type='button'
              className='btn btn-xs btn-ghost'
              aria-expanded={youtubeSettingsOpen}
              onClick={() => void handleToggleYouTubeSettings()}
            >
              YouTube 검색 설정
            </button>
            {activeTutor && (
              <button
                type='button'
                className='btn btn-xs btn-ghost'
                aria-pressed={focusChat}
                onClick={() => setFocusChat((current) => !current)}
              >
                {focusChat ? '기본 보기' : '대화 몰입 보기'}
              </button>
            )}
            <button
              type='button'
              className='btn btn-xs btn-ghost'
              onClick={() => void handlePruneTtl()}
            >
              🧹 1년 TTL 정리
            </button>
            <button type='button' className='btn btn-xs btn-ghost' onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        {youtubeSettingsOpen && (
          <form
            onSubmit={(event) => void handleSaveYouTubeApiKey(event)}
            className='space-y-2 border-b border-base-300 bg-base-200/40 px-5 py-3 text-xs'
          >
            <div className='font-semibold'>공개 YouTube 영상 검색</div>
            <p className='text-[11px] opacity-70'>
              API 키는 이 기기의 운영체제 보안 저장소에 보관합니다. Google Cloud에서 YouTube Data
              API v3만 허용하도록 키를 제한하세요. 검색을 켜면 자막이 없는 질문에서 선생님 주제와
              현재 질문만 Google에 전송되며, 검색 1회당 기본 할당량 1단위를 사용합니다.
            </p>
            <div className='space-y-2 rounded-lg border border-base-300 p-2'>
              <div className='font-semibold'>내 영상 자막 가져오기</div>
              <p className='text-[11px] opacity-70'>
                Google 계정 연결은 YouTube 영상·평가·댓글·자막을 보고 수정하거나 삭제할 수 있는 넓은 권한을 요청합니다.
                이 앱은 자막 목록과 다운로드만 호출하며, 계정에서 편집할 수 있는 영상만 지원합니다. 가져올 때마다 YouTube
                할당량 250단위(목록 50 + 다운로드 200)를 사용합니다. 권한 세부 내용은{' '}
                <a
                  className='link'
                  href='https://developers.google.com/identity/protocols/oauth2/scopes#youtube'
                  target='_blank'
                  rel='noopener noreferrer'
                >
                  Google 공식 범위 설명
                </a>
                에서 확인할 수 있습니다.
              </p>
              <div className='flex flex-wrap gap-2'>
                {youtubeCaptionConnected ? (
                  <button
                    type='button'
                    className='btn btn-xs btn-error btn-outline'
                    disabled={captionLoading}
                    onClick={() => void handleDisconnectYouTubeCaptions()}
                  >
                    이 기기 연결 해제
                  </button>
                ) : (
                  <button
                    type='button'
                    className='btn btn-xs btn-primary'
                    disabled={captionLoading}
                    onClick={() => void handleConnectYouTubeCaptions()}
                  >
                    Google YouTube 계정 연결
                  </button>
                )}
                <span className='self-center text-[10px] opacity-60'>
                  {youtubeCaptionConnected ? '이 기기에서 연결됨' : '사용자가 버튼을 눌렀을 때만 로그인합니다.'}
                </span>
              </div>
            </div>
            <div className='flex flex-wrap gap-2'>
              <input
                aria-label='YouTube Data API key'
                type='password'
                autoComplete='off'
                spellCheck={false}
                value={youtubeApiKeyDraft}
                onChange={(event) => setYoutubeApiKeyDraft(event.target.value)}
                placeholder={
                  youtubeApiKeySaved
                    ? '저장된 키를 바꾸려면 새 키 입력'
                    : '제한된 YouTube Data API 키'
                }
                className='input input-xs input-bordered min-w-64 flex-1'
              />
              <button
                type='submit'
                className='btn btn-xs btn-primary'
                disabled={!youtubeApiKeyDraft.trim()}
              >
                기기에 안전하게 저장
              </button>
              {youtubeApiKeySaved && (
                <button
                  type='button'
                  className='btn btn-xs btn-error btn-outline'
                  onClick={() => void handleClearYouTubeApiKey()}
                >
                  키 삭제
                </button>
              )}
            </div>
            <label className='flex items-center gap-2 text-[11px]'>
              <input
                type='checkbox'
                className='checkbox checkbox-xs'
                checked={youtubeSearchEnabled}
                disabled={!youtubeApiKeySaved}
                onChange={(event) => void handleToggleYouTubeSearch(event.target.checked)}
              />
              자막이 없는 질문에서 관련 공개 YouTube 영상을 자동 검색
            </label>
          </form>
        )}
        <div
          className={`grid flex-1 grid-cols-1 ${focusChat ? '' : 'md:grid-cols-5'} overflow-hidden`}
        >
          {!focusChat && (
            <>
              {/* Left: Teacher List & New Teacher Form */}
              <div className='md:col-span-2 border-r border-base-300 overflow-y-auto p-3 space-y-3'>
                <div className='space-y-1.5'>
                  <div className='text-[11px] font-bold opacity-60'>
                    등록된 AI 선생님 ({profiles.length})
                  </div>
                  {profiles.map((p) => (
                    <button
                      key={p.id}
                      type='button'
                      onClick={() => setActiveId(p.id)}
                      className={`w-full flex items-center gap-2 rounded-xl border p-2 text-left text-xs transition-all cursor-pointer ${
                        p.id === activeId
                          ? 'border-primary bg-primary/10 font-semibold'
                          : 'border-base-300 hover:bg-base-200'
                      }`}
                    >
                      <span className='text-xl'>{p.avatar}</span>
                      <div className='min-w-0 flex-1'>
                        <div className='truncate'>{p.name}</div>
                        <div className='truncate text-[10px] opacity-60'>
                          {p.subject} · {p.selected_model}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => void handleCreateTutor(e)}
                  className='space-y-2 rounded-xl border border-base-300 bg-base-200/40 p-2.5 text-xs'
                >
                  <div className='font-bold text-[11px]'>+ 새 선생님 / 유튜브 DB 등록</div>
                  <div className='flex gap-1.5'>
                    <input
                      value={avatar}
                      onChange={(e) => setAvatar(e.target.value)}
                      className='input input-xs input-bordered w-12 text-center'
                      placeholder='🧑'
                    />
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className='input input-xs input-bordered flex-1'
                      placeholder='선생님 이름 (예: 파인만)'
                    />
                  </div>
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className='input input-xs input-bordered w-full'
                    placeholder='과목/분야 (예: 물리학, 영어)'
                  />
                  <input
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    className='input input-xs input-bordered w-full'
                    placeholder='YouTube URL (선택)'
                  />
                  <input
                    value={youtubeTitle}
                    onChange={(e) => setYoutubeTitle(e.target.value)}
                    className='input input-xs input-bordered w-full'
                    placeholder='영상 제목 (선택)'
                  />
                  <textarea
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    className='textarea textarea-xs textarea-bordered w-full h-20'
                    placeholder='유튜브 대본 / 인터뷰 텍스트 (1년 TTL 자동 관리)'
                  />
                  <label className='flex items-center gap-2'>
                    <span>자막 파일 가져오기</span>
                    <input
                      aria-label='YouTube 자막 파일 가져오기'
                      type='file'
                      accept='.vtt,.srt,.txt,text/vtt,application/x-subrip,text/plain'
                      disabled={captionLoading}
                      onChange={(e) => void handleCaptionFile(e)}
                      className='file-input file-input-xs file-input-bordered'
                    />
                  </label>
                  <button
                    type='button'
                    className='btn btn-xs btn-outline w-full'
                    disabled={captionLoading || !youtubeCaptionConnected || !youtubeUrl.trim()}
                    onClick={() => void handleImportYouTubeCaptions()}
                  >
                    {captionLoading ? '자막 가져오는 중…' : '편집 가능한 YouTube 영상에서 자막 가져오기 · 할당량 250'}
                  </button>
                  <button type='submit' className='btn btn-xs btn-primary w-full'>
                    선생님 저장 (AI Router)
                  </button>
                </form>
              </div>
            </>
          )}{' '}
          {/* Right: 1:1 Teacher Chat & Book Export */}
          <div
            className={`${focusChat ? 'md:col-span-5 p-6' : 'md:col-span-3 p-3'} flex flex-col overflow-hidden`}
          >
            {activeTutor ? (
              <>
                <div className='mb-2 flex items-center justify-between rounded-xl border border-base-300 bg-base-200/40 px-3 py-2'>
                  <div className='flex items-center gap-2 min-w-0'>
                    <span className='text-2xl'>{activeTutor.avatar}</span>
                    <div className='min-w-0'>
                      <div className='text-xs font-bold truncate'>
                        {activeTutor.name} · {activeTutor.subject}
                      </div>
                      <div className='text-[10px] opacity-60 truncate'>
                        모델: {activeTutor.selected_model}{' '}
                        {activeTutor.youtube_title ? `· 📺 ${activeTutor.youtube_title}` : ''}
                      </div>
                      {getSafeYoutubeSourceUrl(activeTutor.youtube_url) && (
                        <a
                          href={getSafeYoutubeSourceUrl(activeTutor.youtube_url) ?? undefined}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='text-[10px] text-primary underline'
                        >
                          원문 영상 열기
                        </a>
                      )}
                    </div>
                  </div>
                  <div className='flex gap-1'>
                    <button
                      type='button'
                      className='btn btn-xs btn-accent'
                      onClick={() => void handleExportBook()}
                    >
                      📖 책으로 내보내기
                    </button>
                    <button
                      type='button'
                      className='btn btn-xs btn-outline'
                      onClick={() => void handleExportEpub()}
                    >
                      EPUB 저장
                    </button>
                  </div>
                </div>

                <div className='flex-1 overflow-y-auto space-y-2 pr-1'>
                  {activeTutor.messages.length === 0 ? (
                    <div className='rounded-xl border border-dashed border-base-300 p-4 text-center text-xs opacity-60'>
                      선생님에게 질문을 보내면 대본 DB를 참고해 답변하고, 대화 전체를 책으로 내보낼
                      수 있습니다.
                    </div>
                  ) : (
                    activeTutor.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                          m.role === 'user'
                            ? 'ml-8 bg-primary text-primary-content'
                            : 'mr-8 bg-base-200'
                        }`}
                      >
                        <div className='text-[10px] opacity-70 mb-0.5'>
                          {m.role === 'user' ? '나' : activeTutor.name}
                        </div>
                        <div className='whitespace-pre-wrap'>
                          {renderTutorMessageContent(m.content)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {relatedVideos.length > 0 && (
                  <section
                    aria-label='관련 YouTube 영상'
                    className='space-y-1 rounded-lg border border-base-300 p-2'
                  >
                    <div className='text-[10px] font-semibold opacity-70'>
                      관련 공개 YouTube 영상
                    </div>
                    {relatedVideos.map((video) => (
                      <a
                        key={video.videoId}
                        href={video.url}
                        target='_blank'
                        rel='noopener noreferrer'
                        aria-label={'관련 영상: ' + video.title}
                        className='block rounded p-1 text-[11px] hover:bg-base-200'
                      >
                        <div className='font-medium'>{video.title}</div>
                        <div className='opacity-60'>{video.channelTitle}</div>
                        {video.description && (
                          <div className='line-clamp-2 opacity-70'>{video.description}</div>
                        )}
                      </a>
                    ))}
                  </section>
                )}

                {visualReferences.length > 0 && (
                  <section
                    aria-label='Wikimedia Commons 시각 참고 자료'
                    className='grid grid-cols-2 gap-2 rounded-lg border border-base-300 p-2'
                  >
                    <div className='col-span-2 text-[10px] font-semibold opacity-70'>
                      관련 시각 자료 · Wikimedia Commons
                    </div>
                    {visualReferences.map((reference) => (
                      <figure key={reference.sourceUrl} className='min-w-0 space-y-1'>
                        <a
                          href={reference.sourceUrl}
                          target='_blank'
                          rel='noopener noreferrer'
                          aria-label={'원본 이미지: ' + reference.title}
                        >
                          <img
                            src={reference.thumbnailUrl}
                            alt={reference.title}
                            loading='lazy'
                            referrerPolicy='no-referrer'
                            className='h-24 w-full rounded object-cover'
                          />
                        </a>
                        <figcaption className='truncate text-[10px]'>
                          <a
                            href={reference.sourceUrl}
                            target='_blank'
                            rel='noopener noreferrer'
                            className='link'
                          >
                            {reference.title.replace(/^File:/, '')}
                          </a>
                          <div className='opacity-60'>
                            {reference.license || '라이선스는 출처 페이지 확인'}
                          </div>
                        </figcaption>
                      </figure>
                    ))}
                  </section>
                )}

                <form onSubmit={(e) => void handleSendQuestion(e)} className='mt-2 flex gap-2'>
                  <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={`${activeTutor.name}에게 질문하기...`}
                    className='input input-sm input-bordered flex-1 text-xs'
                  />
                  <button type='submit' className='btn btn-sm btn-primary text-xs'>
                    전송
                  </button>
                </form>
              </>
            ) : (
              <div className='flex flex-1 items-center justify-center text-xs opacity-60'>
                왼쪽에서 AI 선생님을 선택하거나 새로 등록하세요.
              </div>
            )}
            {statusMsg && <div className='mt-2 text-[11px] text-info'>{statusMsg}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
