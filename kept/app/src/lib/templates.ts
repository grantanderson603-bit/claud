import type { JSONContent } from '@tiptap/core';
import { walk } from './content';

/** Starter templates shipped with Kept (Markdown; converted on first run). */
export const STARTER_TEMPLATES: { name: string; markdown: string }[] = [
  {
    name: 'Meeting notes',
    markdown: `## Meeting — {{date}}\n\n**Attendees:** {{name}}\n\n### Agenda\n\n- \n\n### Notes\n\n- \n\n### Decisions\n\n- \n\n### Action items\n\n- [ ] \n`,
  },
  {
    name: '1:1',
    markdown: `## 1:1 with {{name}} — {{date}}\n\n### Topics\n\n- \n\n### Feedback\n\n- \n\n### Goals\n\n- \n\n### Follow-ups\n\n- [ ] \n`,
  },
  {
    name: 'Weekly plan',
    markdown: `## Week of {{date}}\n\n### Priorities\n\n1. \n\n### Tasks\n\n- [ ] \n\n### Checkpoints\n\n- Mid-week: \n- Friday review: \n`,
  },
  {
    name: 'Daily journal',
    markdown: `## {{date}}\n\n### Highlights\n\n- \n\n### What I learned\n\n- \n\n### Reflection\n\nHow did today go?\n`,
  },
  {
    name: 'Project brief',
    markdown: `## Project: {{name}}\n\n_Started {{date}}_\n\n### Scope\n\n\n### Goals\n\n- \n\n### Milestones\n\n- [ ] \n\n### Stakeholders\n\n- \n\n### Risks\n\n- \n`,
  },
  {
    name: 'Interview',
    markdown: `## Interview: {{name}} — {{date}}\n\n### Candidate details\n\n- Role: \n- Background: \n\n### Questions\n\n1. \n\n### Evaluation\n\n| Area | Rating | Notes |\n| --- | --- | --- |\n| Skills |  |  |\n| Communication |  |  |\n| Fit |  |  |\n`,
  },
  {
    name: 'Sales call',
    markdown: `## Call with {{name}} — {{date}}\n\n### Discovery questions\n\n- \n\n### Objections\n\n- \n\n### Next steps\n\n- [ ] \n\n### Owners\n\n- \n`,
  },
  {
    name: 'Bug report',
    markdown: `## Bug: {{name}}\n\n_Reported {{date}}_\n\n### Steps to reproduce\n\n1. \n\n### Expected\n\n\n### Actual\n\n\n### Environment\n\n- \n\n### Severity\n\n- \n`,
  },
];

export function formatTemplateDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

export function templateNeedsName(doc: JSONContent): boolean {
  let needs = false;
  walk(doc, (n) => {
    if (n.type === 'text' && n.text?.includes('{{name}}')) needs = true;
  });
  return needs;
}

/** Fill `{{date}}` with today's date and `{{name}}` with the given value. */
export function fillTemplate(doc: JSONContent, vars: { date?: Date; name?: string }): JSONContent {
  const copy = structuredClone(doc);
  const date = formatTemplateDate(vars.date);
  walk(copy, (n) => {
    if (n.type === 'text' && n.text) {
      n.text = n.text.replace(/\{\{\s*date\s*\}\}/gi, date).replace(/\{\{\s*name\s*\}\}/gi, vars.name ?? '');
    }
  });
  // Drop text nodes left empty by an empty {{name}}.
  walk(copy, (n) => {
    if (n.content) n.content = n.content.filter((c) => c.type !== 'text' || (c.text ?? '') !== '');
  });
  return copy;
}
