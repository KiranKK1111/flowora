import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { insertTemplate } from '@/documents/actions';
import { setOverlay, useStore } from '@/state/store';
import { Dialog } from '@/ui/Dialog';
import { allTemplates, buildTemplate, type TemplateDef } from './templates';
import { Thumb } from './Thumb';
import '@/board/board.css';

function TemplateCard({ template }: { template: TemplateDef }) {
  const elements = useMemo(() => buildTemplate(template), [template]);
  return (
    <button
      type="button"
      className="template"
      data-template={template.id}
      onClick={() => {
        setOverlay(null);
        void insertTemplate(template.id);
      }}
    >
      <div className="template-thumb">
        {elements.length ? <Thumb elements={elements} width={196} height={124} pad={12} /> : <Plus size={26} className="template-blank" />}
      </div>
      <div className="template-meta">
        <strong>{template.name}</strong>
        <span>{template.description}</span>
      </div>
    </button>
  );
}

/** The template picker. Loaded on demand together with the board renderer. */
export default function TemplateGallery() {
  const onBoard = useStore((s) => (s.activeId ? s.docs[s.activeId]?.kind === 'board' : false));
  return (
    <Dialog open title="Templates" onClose={() => setOverlay(null)} width={900}>
      <p className="templates-intro">
        {onBoard ? 'A template is added to the board you have open.' : 'A template opens on a new board.'} Everything in it stays editable.
      </p>
      <div className="templates" data-testid="templates">
        {allTemplates().map((template) => (
          <TemplateCard key={template.id} template={template} />
        ))}
      </div>
    </Dialog>
  );
}
