'use client';

import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface GrowthChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface SkillNode {
  id: string;
  name: string;
  category: string;
  folder_tag: string;
  keywords: string[];
  target_hours: number;
  logged_hours: number;
  reading_sessions: number;
  writing_sessions: number;
  quiz_correct: number;
  quiz_total: number;
  tree_stage: number;
  problem_goal: string;
  checklist: GrowthChecklistItem[];
}

export interface SelahSermonEntry {
  id: string;
  title: string;
  source_path: string;
  transcript: string;
  recorded_unix: number;
  last_quizzed_unix: number;
  key_takeaways: string[];
}

export interface ResearcherProfile {
  id: string;
  name: string;
  modality: string;
  modality_label: string;
  passion_score: number;
  speakable_accuracy: number;
  trials: number;
  negative_hits: number;
}

export interface CouncilMeetingRecord {
  timestamp_unix: number;
  trigger_reason: string;
  previous_modality: string;
  chosen_modality: string;
  summary: string;
}

export interface GrowthDatabase {
  skills: SkillNode[];
  active_skill_id: string | null;
  sermons: SelahSermonEntry[];
  researchers: ResearcherProfile[];
  active_modality: string;
  council_logs: CouncilMeetingRecord[];
  recall_exclude_older_than_days: number;
  forest_quests_completed: number;
}

interface GrowthSkillTreeDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentText: string;
  documents: Array<{ id: string; title: string; body: string; updatedAt: string }>;
  onJumpToDocument: (docId: string) => void;
  onOpen3DForest: (skills: SkillNode[]) => void;
}

export default function GrowthSkillTreeDrawer({
  isOpen,
  onClose,
  currentText,
  documents,
  onJumpToDocument,
  onOpen3DForest,
}: GrowthSkillTreeDrawerProps) {
  const [db, setDb] = useState<GrowthDatabase | null>(null);
  const [tab, setTab] = useState<'skill' | 'selah' | 'researchers' | 'notion'>('skill');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillGoal, setNewSkillGoal] = useState('');
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [sermonTitle, setSermonTitle] = useState('');
  const [sermonText, setSermonText] = useState('');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [staleDays, setStaleDays] = useState(45);
  const [readingStartedAt, setReadingStartedAt] = useState<number | null>(null);
  const [readingClockNow, setReadingClockNow] = useState(() => Date.now());

  useEffect(() => {
    if (readingStartedAt === null) return;
    const timer = window.setInterval(() => setReadingClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [readingStartedAt]);

  const loadState = async () => {
    try {
      const state = await invoke<GrowthDatabase>('growth_get_state');
      setDb(state);
      setStaleDays(state.recall_exclude_older_than_days);
    } catch (e) {
      setStatusMsg(`Rust 성장 엔진 연결 대기: ${String(e)}`);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadState();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeSkill =
    db?.skills.find((s) => s.id === db.active_skill_id) ?? db?.skills[0] ?? null;
  const activeResearcher = db?.researchers.find((researcher) => researcher.modality === db.active_modality);

  const handleDetectFromWriting = async (isMillie: boolean) => {
    try {
      const res = await invoke<{ message: string; db: GrowthDatabase }>(
        'growth_detect_and_log_activity',
        {
          text: currentText || activeSkill?.keywords.join(' ') || '관계 대화',
          folderHint: activeSkill?.folder_tag ?? null,
          isReadingMillie: isMillie,
          hoursDelta: 0.5,
        }
      );
      setDb(res.db);
      setStatusMsg(res.message);
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const handleStartReading = () => {
    const now = Date.now();
    setReadingStartedAt(now);
    setReadingClockNow(now);
    setStatusMsg('독서 시간 기록을 시작했습니다. 종료하면 실제 경과 시간이 저장됩니다.');
  };

  const handleStopReading = async () => {
    if (readingStartedAt === null) return;
    const elapsedMs = Math.max(0, Date.now() - readingStartedAt);
    setReadingStartedAt(null);
    if (elapsedMs < 180_000) {
      setStatusMsg('3분 미만의 독서 시간은 기록하지 않았습니다.');
      return;
    }

    const hoursDelta = Math.round((elapsedMs / 3_600_000) * 100) / 100;
    try {
      const res = await invoke<{ message: string; db: GrowthDatabase }>(
        'growth_detect_and_log_activity',
        {
          text: currentText || activeSkill?.keywords.join(' ') || '독서',
          folderHint: activeSkill?.folder_tag ?? null,
          isReadingMillie: true,
          hoursDelta,
        }
      );
      setDb(res.db);
      setStatusMsg(`실제 독서 경과 ${(elapsedMs / 60_000).toFixed(1)}분 (${hoursDelta.toFixed(2)}h)을 저장했습니다. ${res.message}`);
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    try {
      const next = await invoke<GrowthDatabase>('growth_upsert_skill', {
        skill: {
          id: `skill_${Date.now()}`,
          name: newSkillName.trim(),
          category: '사용자 맞춤 성장',
          folder_tag: `서재/${newSkillName.trim()}`,
          keywords: newSkillKeywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          target_hours: 10000,
          logged_hours: 0.5,
          reading_sessions: 0,
          writing_sessions: 1,
          quiz_correct: 0,
          quiz_total: 0,
          tree_stage: 1,
          problem_goal: newSkillGoal.trim() || '1만 시간 몰입으로 삶에 체화하기',
          checklist: [
            { id: `c_${Date.now()}_1`, label: '관련 도서 15분 읽기 & 생각 기록', done: false },
            { id: `c_${Date.now()}_2`, label: '실전 말하기/행동 퀴즈 통과', done: false },
          ],
        },
      });
      setDb(next);
      setNewSkillName('');
      setNewSkillGoal('');
      setNewSkillKeywords('');
      setStatusMsg('새 1만 시간 스킬 노드가 추가되었습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const handleIngestSelah = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sermonTitle.trim() || !sermonText.trim()) return;
    try {
      const next = await invoke<GrowthDatabase>('growth_ingest_selah_sermon', {
        title: sermonTitle.trim(),
        sourcePath: 'Selah/음성변환_노트',
        transcript: sermonText.trim(),
      });
      setDb(next);
      setSermonTitle('');
      setSermonText('');
      setStatusMsg('Selah 설교 대본이 등록되어 주중 리마인더 & 퀴즈가 준비되었습니다.');
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const handleNegativeFeedback = async (isNegative: boolean) => {
    try {
      const next = await invoke<GrowthDatabase>('growth_record_learning_feedback', {
        triggerReason: feedbackComment.trim() || (isNegative ? '교육 방식 변경 요청' : '열정적 학습 완료'),
        isNegative,
        passionRating: isNegative ? 0.2 : 0.92,
        speakableOk: !isNegative,
      });
      setDb(next);
      setFeedbackComment('');
      setStatusMsg(
        isNegative
          ? '연구원 회의를 소집해 새로운 교육 방식으로 진화했습니다!'
          : '학습 열정 및 말하기 정교화 지표가 상승했습니다!'
      );
    } catch (e) {
      setStatusMsg(String(e));
    }
  };

  const cutoffMs = Date.now() - staleDays * 86400 * 1000;
  const recentDocs = documents.filter((d) => {
    const t = Date.parse(d.updatedAt);
    return !Number.isNaN(t) && t >= cutoffMs;
  });

  return (
    <div className="fixed inset-0 z-[110] flex justify-end bg-black/55 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-3xl flex-col border-l border-base-300 bg-base-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-base-300 px-5 py-3">
          <div>
            <h2 className="text-sm font-bold">🌱 1만 시간 스킬트리 · AI 성장 가이드 & 진화 연구원</h2>
            <p className="text-[11px] opacity-60">
              밀리의 서재 · Selah 설교 · 노션 배제 필터 · 3D 숲 & 마을 교실 연동 (Rust 엔진)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn btn-xs btn-success"
              onClick={() => onOpen3DForest(db?.skills ?? [])}
            >
              🌲 3D 숲 & 마을 열기
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-base-300 px-5 py-2 text-xs">
          {[
            ['skill', '🌳 스킬트리 & 밀리'],
            ['selah', '🎙️ Selah 설교 주중퀴즈'],
            ['researchers', '🧪 개인 연구원 회의'],
            ['notion', '📓 노션 · 본문 바로가기'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as typeof tab)}
              className={`btn btn-xs ${tab === id ? 'btn-primary' : 'btn-ghost'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {tab === 'skill' && db && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {db.skills.map((s) => {
                  const pct = Math.min(100, (s.logged_hours / s.target_hours) * 100);
                  return (
                    <div
                      key={s.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        s.id === activeSkill?.id ? 'border-primary bg-primary/5' : 'border-base-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{s.name}</span>
                        <span className="badge badge-xs badge-success">나무 Lv.{s.tree_stage}</span>
                      </div>
                      <p className="opacity-70">{s.problem_goal}</p>
                      <progress className="progress progress-primary w-full" value={pct} max={100} />
                      <div className="flex justify-between text-[11px] opacity-65">
                        <span>{s.logged_hours.toFixed(1)}h / {s.target_hours}h</span>
                        <span>독서 {s.reading_sessions} · 집필 {s.writing_sessions}</span>
                      </div>
                      <div className="space-y-1 pt-1">
                        {s.checklist.map((c) => (
                          <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={c.done}
                              onChange={() =>
                                void invoke<GrowthDatabase>('growth_toggle_checklist', {
                                  skillId: s.id,
                                  checklistId: c.id,
                                }).then(setDb)
                              }
                              className="checkbox checkbox-xs checkbox-primary"
                            />
                            <span className={c.done ? 'line-through opacity-50' : ''}>{c.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2 rounded-xl border border-base-300 bg-base-200/40 p-3">
                <button
                  type="button"
                  className="btn btn-xs btn-outline"
                  onClick={() => void invoke('launch_millie_app').catch(() => {})}
                >
                  📱 밀리의 서재 실행
                </button>
                <button
                  type="button"
                  className={`btn btn-xs ${readingStartedAt === null ? 'btn-primary' : 'btn-error'}`}
                  onClick={() => void (readingStartedAt === null ? handleStartReading() : handleStopReading())}
                  aria-pressed={readingStartedAt !== null}
                >
                  {readingStartedAt === null
                    ? '📖 독서 타이머 시작'
                    : `⏹ 독서 저장 · ${String(Math.floor((readingClockNow - readingStartedAt) / 3_600_000)).padStart(2, '0')}:${String(Math.floor(((readingClockNow - readingStartedAt) % 3_600_000) / 60_000)).padStart(2, '0')}:${String(Math.floor(((readingClockNow - readingStartedAt) % 60_000) / 1000)).padStart(2, '0')}`}
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() => void handleDetectFromWriting(false)}
                >
                  ✍️ 현재 원고 주제 자동 연결 (+0.5h 수동 기록)
                </button>
              </div>

              <form onSubmit={(e) => void handleAddSkill(e)} className="rounded-xl border border-base-300 p-3 space-y-2">
                <div className="font-bold">+ 새 성장 스킬트리 추가</div>
                <input
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  className="input input-xs input-bordered w-full"
                  placeholder="스킬 이름 (예: 갈등 없는 말하기, 감정 경청)"
                />
                <input
                  value={newSkillGoal}
                  onChange={(e) => setNewSkillGoal(e.target.value)}
                  className="input input-xs input-bordered w-full"
                  placeholder="해결하고자 하는 문제 / 달성 목표"
                />
                <input
                  value={newSkillKeywords}
                  onChange={(e) => setNewSkillKeywords(e.target.value)}
                  className="input input-xs input-bordered w-full"
                  placeholder="자동 인식 키워드 (쉼표 구분: 관계, 말, 경청, 여자친구)"
                />
                <button type="submit" className="btn btn-xs btn-primary">스킬트리 등록</button>
              </form>
            </>
          )}

          {tab === 'selah' && db && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-base-300 bg-base-200/40 p-3">
                <span>Selah 설교 녹음·노트 텍스트 변환 및 주중(수/목) 리마인더 퀴즈</span>
                <button
                  type="button"
                  className="btn btn-xs btn-outline"
                  onClick={() => void invoke('launch_selah_app').catch(() => {})}
                >
                  🎙️ Selah 앱 열기
                </button>
              </div>
              <form onSubmit={(e) => void handleIngestSelah(e)} className="space-y-2 rounded-xl border border-base-300 p-3">
                <input
                  value={sermonTitle}
                  onChange={(e) => setSermonTitle(e.target.value)}
                  className="input input-xs input-bordered w-full"
                  placeholder="설교 제목 (예: 사랑은 오래 참고 온유하며)"
                />
                <textarea
                  value={sermonText}
                  onChange={(e) => setSermonText(e.target.value)}
                  className="textarea textarea-xs textarea-bordered w-full h-24"
                  placeholder="Selah에서 녹음/텍스트 변환된 설교 노트 붙여넣기..."
                />
                <button type="submit" className="btn btn-xs btn-primary">주중 리마인더 & 퀴즈 등록</button>
              </form>
              {db.sermons.map((s) => (
                <div key={s.id} className="rounded-xl border border-base-300 p-3 space-y-1">
                  <div className="font-bold">{s.title}</div>
                  <div className="opacity-70">핵심 요약: {s.key_takeaways.join(' / ')}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'researchers' && db && (
            <div className="space-y-3">
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                현재 선택된 최적 교육 방식: <strong className="text-primary">{activeResearcher?.modality_label ?? db.active_modality}</strong>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {db.researchers.map((r) => (
                  <div key={r.id} className="rounded-xl border border-base-300 p-3">
                    <div className="font-bold">{r.name}</div>
                    <div className="opacity-70 mb-1">{r.modality_label}</div>
                    <div className="text-[11px] opacity-80">
                      열정 지수 {(r.passion_score * 100).toFixed(0)}% · 말하기 실천 정교도 {(r.speakable_accuracy * 100).toFixed(0)}%
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-base-300 p-3 space-y-2">
                <input
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  className="input input-xs input-bordered w-full"
                  placeholder="피드백 입력 (예: 글만 읽으니 지루해, 이미지나 롤플레이로 해줘)"
                />
                <div className="flex gap-2">
                  <button type="button" className="btn btn-xs btn-success" onClick={() => void handleNegativeFeedback(false)}>
                    👍 열정적으로 외워지고 입 밖으로 잘 나옴
                  </button>
                  <button type="button" className="btn btn-xs btn-warning" onClick={() => void handleNegativeFeedback(true)}>
                    👎 변곡점/부정 피드백 (연구원 회의 소집)
                  </button>
                </div>
              </div>
              {db.council_logs.map((log, i) => (
                <div key={i} className="rounded-xl border border-base-300 bg-base-200/40 p-2.5 text-[11px]">
                  {log.summary}
                </div>
              ))}
            </div>
          )}

          {tab === 'notion' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-base-300 p-3 flex items-center justify-between gap-3">
                <span>Recall Quiz에서 제외할 오래된 노트 기준 (일):</span>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={staleDays}
                  onChange={(e) => setStaleDays(Number(e.target.value) || 45)}
                  className="input input-xs input-bordered w-24"
                />
              </div>
              <div className="text-[11px] opacity-70">
                최근 {staleDays}일 이내 활성 글 {recentDocs.length}건 / 전체 {documents.length}건 (클릭 시 본문으로 바로 이동)
              </div>
              <div className="space-y-2">
                {recentDocs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-xl border border-base-300 p-2.5">
                    <div className="min-w-0 pr-2">
                      <div className="font-bold truncate">{d.title || '제목 없는 글'}</div>
                      <div className="text-[11px] opacity-60 truncate">{(d.body || '').slice(0, 80)}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-primary shrink-0"
                      onClick={() => {
                        onJumpToDocument(d.id);
                        onClose();
                      }}
                    >
                      본문으로 바로 가기 →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {statusMsg && <div className="rounded-lg bg-info/10 px-3 py-2 text-info">{statusMsg}</div>}
        </div>
      </div>
    </div>
  );
}
