'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { invoke } from '@tauri-apps/api/core';

export interface VillageSkillTreeItem {
  id: string;
  name: string;
  logged_hours: number;
  target_hours: number;
  tree_stage: number;
}

interface VillageState {
  local_hour: number;
  is_night: boolean;
  teacher_name: string;
  teacher_activity: string;
  teacher_dialogue: string;
  students_in_classroom: number;
}

interface ForestVillage3DModalProps {
  isOpen: boolean;
  onClose: () => void;
  skills: VillageSkillTreeItem[];
  onQuestCompleted?: (skillId: string) => void;
}

export default function ForestVillage3DModal({
  isOpen,
  onClose,
  skills,
  onQuestCompleted,
}: ForestVillage3DModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [nightOverride, setNightOverride] = useState<boolean | null>(null);
  const [villageState, setVillageState] = useState<VillageState | null>(null);
  const [statusBanner, setStatusBanner] = useState(
    'WASD / 방향키로 숲을 뛰어다니며 퀘스트 빛구슬을 모으고, 마을 교실의 선생님에게 말을 걸어보세요!'
  );
  const [showDialogue, setShowDialogue] = useState(false);

  const effectiveHour =
    nightOverride === null ? new Date().getHours() : nightOverride ? 22 : 14;
  const isNight = effectiveHour >= 21 || effectiveHour < 6;

  useEffect(() => {
    if (!isOpen) return;
    invoke<VillageState>('growth_get_village_state', { localHour: effectiveHour })
      .then(setVillageState)
      .catch(() => {
        setVillageState({
          local_hour: effectiveHour,
          is_night: isNight,
          teacher_name: '마을 스승 아라키스',
          teacher_activity: isNight
            ? '밤이 깊어 교실 등불을 끄고 휴식 중'
            : '교실에서 다른 학생들을 가르치는 중',
          teacher_dialogue: isNight
            ? '밤이 깊었구나. 오늘도 충분히 잘 자랐다. 푹 쉬고 다음에 또 찾아와라.'
            : '어서 오너라! 학생들과 말의 온도를 연습하고 있었단다. 오늘 배운 문장을 하나 말해볼래?',
          students_in_classroom: isNight ? 0 : 4,
        });
      });
  }, [isOpen, effectiveHour, isNight]);

  useEffect(() => {
    if (!isOpen || !mountRef.current) return;
    const container = mountRef.current;
    const width = container.clientWidth || 860;
    const height = container.clientHeight || 500;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isNight ? 0x0b1021 : 0x9bd6ff);
    scene.fog = new THREE.FogExp2(isNight ? 0x0b1021 : 0xbbe4ff, 0.022);

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 200);
    camera.position.set(0, 11, 16);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    const ambient = new THREE.AmbientLight(isNight ? 0x3b4d7a : 0xfff5e4, isNight ? 0.6 : 1.0);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(isNight ? 0x8ab4ff : 0xfff2cc, isNight ? 0.7 : 1.5);
    sun.position.set(12, 20, 10);
    sun.castShadow = true;
    scene.add(sun);

    // Ground (Forest & Village Meadow)
    const groundGeo = new THREE.CircleGeometry(40, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0x16291e : 0x4c9a57,
      roughness: 0.9,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Growing 3D Skill Trees
    skills.forEach((skill, idx) => {
      const angle = (idx / Math.max(1, skills.length)) * Math.PI * 1.2 - Math.PI * 0.6;
      const radius = 8.5;
      const tx = Math.cos(angle) * radius - 4;
      const tz = Math.sin(angle) * radius - 2;
      const stage = Math.max(1, Math.min(5, skill.tree_stage || 1));

      const treeGroup = new THREE.Group();
      treeGroup.position.set(tx, 0, tz);

      const trunkHeight = 1.4 + stage * 0.75;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22 + stage * 0.04, 0.36 + stage * 0.05, trunkHeight, 8),
        new THREE.MeshStandardMaterial({ color: 0x6b4423 })
      );
      trunk.position.y = trunkHeight / 2;
      trunk.castShadow = true;
      treeGroup.add(trunk);

      for (let layer = 0; layer < stage; layer++) {
        const crown = new THREE.Mesh(
          new THREE.ConeGeometry(1.5 - layer * 0.2, 1.6, 8),
          new THREE.MeshStandardMaterial({
            color: isNight ? 0x1f5c3a : 0x2e8b57 + layer * 0x051105,
          })
        );
        crown.position.y = trunkHeight + layer * 0.85;
        crown.castShadow = true;
        treeGroup.add(crown);
      }
      scene.add(treeGroup);
    });

    // Village Classroom Pavilion (Right side)
    const classroom = new THREE.Group();
    classroom.position.set(9, 0, -4);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(7, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xd9c2a3 })
    );
    floor.position.y = 0.15;
    classroom.add(floor);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(5.4, 2.4, 4),
      new THREE.MeshStandardMaterial({ color: 0xb45309 })
    );
    roof.position.y = 4.5;
    roof.rotation.y = Math.PI / 4;
    classroom.add(roof);

    // Pillars
    (
      [
        [-3, -2.5],
        [3, -2.5],
        [-3, 2.5],
        [3, 2.5],
      ] as Array<[number, number]>
    ).forEach(([px, pz]) => {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 3.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x78350f })
      );
      pillar.position.set(px, 1.8, pz);
      classroom.add(pillar);
    });

    // Teacher NPC in Classroom
    const teacher = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.38, 0.9, 6, 12),
      new THREE.MeshStandardMaterial({
        color: isNight ? 0x6366f1 : 0xf59e0b,
        emissive: isNight ? 0x1e1b4b : 0x451a03,
      })
    );
    teacher.position.set(0, 1.15, -1.3);
    classroom.add(teacher);

    // Classroom lantern light at night
    if (isNight) {
      const lantern = new THREE.PointLight(0xffb74d, 4, 14);
      lantern.position.set(0, 2.8, 0);
      classroom.add(lantern);
    } else {
      // 4 Students seated in front of teacher during daytime
      [-1.6, -0.55, 0.55, 1.6].forEach((sx) => {
        const student = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.26, 0.65, 4, 8),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8 })
        );
        student.position.set(sx, 0.9, 0.9);
        classroom.add(student);
      });
    }
    scene.add(classroom);

    // Playable Character (User running in the forest)
    const player = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.35, 0.85, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e })
    );
    player.position.set(0, 0.95, 5);
    player.castShadow = true;
    scene.add(player);

    // Quest Orbs scattered in the forest
    const questDefs: Array<{ pos: [number, number, number]; label: string }> = [
      { pos: [-6, 1.0, 3], label: '밀리의 서재 15분 읽기 보상 (+0.5h)' },
      { pos: [-3, 1.0, -6], label: '부드러운 말 한마디 퀴즈 (+0.5h)' },
      { pos: [3, 1.0, 2], label: 'Selah 설교 주중 묵상 보상 (+0.5h)' },
    ];
    const questOrbs: Array<{ mesh: THREE.Mesh; collected: boolean; label: string }> = questDefs.map((q) => {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.7,
        })
      );
      mesh.position.set(q.pos[0], q.pos[1], q.pos[2]);
      scene.add(mesh);
      return { mesh, collected: false, label: q.label };
    });

    // Keyboard movement
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const speed = 6.5 * dt;

      if (keys.has('w') || keys.has('arrowup')) player.position.z -= speed;
      if (keys.has('s') || keys.has('arrowdown')) player.position.z += speed;
      if (keys.has('a') || keys.has('arrowleft')) player.position.x -= speed;
      if (keys.has('d') || keys.has('arrowright')) player.position.x += speed;

      // Clamp inside meadow
      player.position.x = Math.max(-16, Math.min(16, player.position.x));
      player.position.z = Math.max(-14, Math.min(14, player.position.z));

      // Rotate quest orbs & check collection
      questOrbs.forEach((q) => {
        if (q.collected) return;
        q.mesh.rotation.y += dt * 2.2;
        if (player.position.distanceTo(q.mesh.position) < 1.35) {
          q.collected = true;
          q.mesh.visible = false;
          setStatusBanner(`✨ 퀘스트 달성: ${q.label}`);
          const targetSkillId = skills[0]?.id ?? 'skill_relationship_speech';
          invoke('growth_complete_forest_quest', { skillId: targetSkillId, hoursReward: 0.5 })
            .then(() => onQuestCompleted?.(targetSkillId))
            .catch(() => {});
        }
      });

      // Check proximity to Village Classroom
      const distClassroom = Math.hypot(player.position.x - 9, player.position.z - -4);
      if (distClassroom < 4.5) {
        setShowDialogue(true);
      }

      // Smooth follow camera
      camera.position.lerp(
        new THREE.Vector3(player.position.x * 0.6, 10.5, player.position.z + 12),
        0.08
      );
      camera.lookAt(player.position.x, 1.2, player.position.z);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.dispose();
    };
  }, [isOpen, isNight, skills, onQuestCompleted]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl rounded-2xl border border-base-300 bg-base-100 overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-5 py-3">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <span>🌲 3D 성장의 숲 & 마을 교실</span>
              <span className={`badge badge-xs ${isNight ? 'badge-neutral' : 'badge-warning'}`}>
                {isNight ? '🌙 밤 (휴식 시간)' : '☀️ 낮 (수업 진행 중)'}
              </span>
            </h2>
            <p className="text-[11px] opacity-65">{statusBanner}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn btn-xs btn-outline"
              onClick={() => setNightOverride((prev) => (prev === null ? true : !prev))}
            >
              {isNight ? '☀️ 낮으로 보기' : '🌙 밤으로 보기'}
            </button>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={() => setShowDialogue((v) => !v)}
            >
              💬 마을 선생님 대화
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>
              ✕ 닫기
            </button>
          </div>
        </div>

        <div className="relative h-[500px] w-full bg-black">
          <div ref={mountRef} className="h-full w-full" />

          {showDialogue && villageState && (
            <div className="absolute bottom-4 left-4 right-4 mx-auto max-w-2xl rounded-2xl border border-amber-400/40 bg-zinc-950/90 p-4 text-amber-50 shadow-2xl backdrop-blur">
              <div className="flex items-center justify-between mb-1">
                <div className="text-xs font-bold text-amber-300">
                  🧙‍♂️ {villageState.teacher_name} · {villageState.teacher_activity}
                </div>
                <button
                  type="button"
                  className="text-[11px] text-white/50 hover:text-white"
                  onClick={() => setShowDialogue(false)}
                >
                  닫기
                </button>
              </div>
              <p className="text-sm leading-relaxed">“{villageState.teacher_dialogue}”</p>
              <div className="mt-2 text-[11px] text-amber-200/70">
                교실 내 수강 학생: {villageState.students_in_classroom}명 · 현재 시각 기준 {villageState.local_hour}시
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
