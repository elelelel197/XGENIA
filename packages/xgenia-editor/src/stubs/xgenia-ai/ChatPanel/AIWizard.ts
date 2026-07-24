// Fallback: @xgenia-ai/ChatPanel/AIWizard (private module not available)
import React, { useMemo, useState } from 'react';
import { filesystem } from '@xgenia/platform';

type AIWizardProps = {
  showClose?: boolean;
  onCancel?: () => void;
  onComplete?: (
    projectPath: string,
    projectName: string,
    initialPrompt: string,
    images?: any[],
    selectedModel?: string
  ) => void | Promise<void>;
};

const styles: Record<string, React.CSSProperties> = {
  backdrop: {
    position: 'absolute',
    inset: 0,
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(0, 0, 0, 0.72)',
    backdropFilter: 'blur(10px)',
    color: 'rgba(255,255,255,0.86)',
    fontFamily: 'Inter, system-ui, sans-serif'
  },
  panel: {
    width: 520,
    maxWidth: 'calc(100vw - 48px)',
    background: 'rgba(22,22,24,0.96)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 12,
    boxShadow: '0 24px 64px rgba(0,0,0,0.48)',
    padding: 24
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 18
  },
  title: {
    margin: 0,
    fontSize: 18,
    fontWeight: 600
  },
  close: {
    width: 30,
    height: 30,
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.1)',
    background: 'rgba(255,255,255,0.06)',
    color: 'rgba(255,255,255,0.72)',
    cursor: 'pointer'
  },
  label: {
    display: 'block',
    marginBottom: 8,
    fontSize: 12,
    fontWeight: 600,
    color: 'rgba(255,255,255,0.64)'
  },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    height: 38,
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.1)',
    background: 'rgba(255,255,255,0.06)',
    color: 'rgba(255,255,255,0.88)',
    padding: '0 10px',
    outline: 'none',
    fontSize: 13
  },
  textarea: {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: 128,
    resize: 'vertical',
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.1)',
    background: 'rgba(255,255,255,0.06)',
    color: 'rgba(255,255,255,0.88)',
    padding: 10,
    outline: 'none',
    fontSize: 13,
    lineHeight: 1.45
  },
  row: {
    marginBottom: 16
  },
  folderRow: {
    display: 'flex',
    gap: 8
  },
  secondaryButton: {
    height: 38,
    padding: '0 12px',
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(255,255,255,0.07)',
    color: 'rgba(255,255,255,0.78)',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    fontSize: 13
  },
  primaryButton: {
    height: 38,
    padding: '0 16px',
    borderRadius: 6,
    border: '1px solid rgba(103,222,146,0.35)',
    background: '#67DE92',
    color: '#0d0d0e',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    fontSize: 13,
    fontWeight: 600
  },
  footer: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 20
  },
  error: {
    marginTop: 8,
    color: '#ff8f8f',
    fontSize: 12
  }
};

function slugifyProjectName(name: string) {
  const trimmed = name.trim();
  const slug = trimmed
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  return slug || 'Untitled';
}

export function AIWizard({ showClose = true, onCancel, onComplete }: AIWizardProps) {
  const [projectName, setProjectName] = useState('Untitled AI Project');
  const [parentFolder, setParentFolder] = useState('');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const finalProjectPath = useMemo(() => {
    if (!parentFolder) return '';
    return filesystem.makeUniquePath(filesystem.join(parentFolder, slugifyProjectName(projectName)));
  }, [parentFolder, projectName]);

  const chooseFolder = async () => {
    setError('');
    try {
      const folder = await filesystem.openDialog({ allowCreateDirectory: true });
      if (folder) setParentFolder(folder);
    } catch (err: any) {
      setError(err?.message || 'Could not open the folder picker.');
    }
  };

  const submit = async () => {
    setError('');

    if (!projectName.trim()) {
      setError('Name the project before continuing.');
      return;
    }

    if (!parentFolder) {
      setError('Choose where to save the project.');
      return;
    }

    if (!prompt.trim()) {
      setError('Describe what you want AI to build.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onComplete?.(finalProjectPath, projectName.trim(), prompt.trim(), [], undefined);
    } catch (err: any) {
      setError(err?.message || 'Could not start the AI project.');
      setIsSubmitting(false);
    }
  };

  return React.createElement(
    'div',
    { style: styles.backdrop },
    React.createElement(
      'div',
      { style: styles.panel },
      React.createElement(
        'div',
        { style: styles.header },
        React.createElement('h2', { style: styles.title }, 'Start with AI'),
        showClose
          ? React.createElement('button', { type: 'button', style: styles.close, onClick: onCancel, title: 'Close' }, 'x')
          : null
      ),
      React.createElement(
        'div',
        { style: styles.row },
        React.createElement('label', { style: styles.label }, 'Project name'),
        React.createElement('input', {
          style: styles.input,
          value: projectName,
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => setProjectName(event.target.value)
        })
      ),
      React.createElement(
        'div',
        { style: styles.row },
        React.createElement('label', { style: styles.label }, 'Location'),
        React.createElement(
          'div',
          { style: styles.folderRow },
          React.createElement('input', {
            style: styles.input,
            value: finalProjectPath || 'No folder selected',
            readOnly: true
          }),
          React.createElement('button', { type: 'button', style: styles.secondaryButton, onClick: chooseFolder }, 'Choose')
        )
      ),
      React.createElement(
        'div',
        { style: styles.row },
        React.createElement('label', { style: styles.label }, 'Prompt'),
        React.createElement('textarea', {
          style: styles.textarea,
          value: prompt,
          placeholder: 'Build a dashboard for...',
          onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setPrompt(event.target.value)
        }),
        error ? React.createElement('div', { style: styles.error }, error) : null
      ),
      React.createElement(
        'div',
        { style: styles.footer },
        React.createElement('button', { type: 'button', style: styles.secondaryButton, onClick: onCancel }, 'Cancel'),
        React.createElement(
          'button',
          { type: 'button', style: styles.primaryButton, onClick: submit, disabled: isSubmitting },
          isSubmitting ? 'Creating...' : 'Create project'
        )
      )
    )
  );
}

export default AIWizard;
