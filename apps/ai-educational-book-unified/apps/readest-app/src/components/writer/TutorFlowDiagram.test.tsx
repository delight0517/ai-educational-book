import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseTutorFlowchart, TutorFlowDiagram } from './TutorFlowDiagram';

describe('TutorFlowDiagram', () => {
  const validFlowchart = [
    'flowchart TD',
    'A[개념 이해] --> B[예제 확인]',
    'B --> C[직접 연습]',
  ].join('\n');

  it('parses a small supported Mermaid flowchart and lays it out in order', () => {
    expect(parseTutorFlowchart(validFlowchart)).toMatchObject({
      direction: 'TB',
      levelCount: 3,
      nodes: [
        { id: 'A', label: '개념 이해', level: 0 },
        { id: 'B', label: '예제 확인', level: 1 },
        { id: 'C', label: '직접 연습', level: 2 },
      ],
    });
  });

  it('rejects cycles and unsupported Mermaid directives', () => {
    expect(
      parseTutorFlowchart(['flowchart TD', 'A[시작] --> B[다음]', 'B --> A'].join('\n')),
    ).toBeNull();
    expect(
      parseTutorFlowchart(['flowchart TD', 'click A "https://example.com"'].join('\n')),
    ).toBeNull();
  });

  it('renders accessible SVG labels as text rather than executable markup', () => {
    const { container } = render(
      <TutorFlowDiagram
        source={['flowchart LR', 'A[<script>alert(1)</script>] --> B[안전하게 배우기]'].join('\n')}
      />,
    );
    expect(screen.getByRole('img', { name: 'AI 학습 흐름도' })).toBeTruthy();
    expect(
      Array.from(container.querySelectorAll('tspan'))
        .map((node) => node.textContent)
        .join(''),
    ).toContain('<script>alert(1)</script>');
    expect(container.querySelector('svg script')).toBeNull();
    expect(container.querySelectorAll('svg rect')).toHaveLength(2);
    expect(container.querySelectorAll('svg line')).toHaveLength(1);
  });
});
