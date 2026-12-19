import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  setSearchQuery,
} from '@codemirror/search';
import type { EditorView, Panel, ViewUpdate } from '@codemirror/view';
import { ArrowDown, ArrowUp, CaseSensitive, ChevronRight, Regex, WholeWord, X } from 'lucide-react';

const MATCH_LIMIT = 2000;
const SCAN_WINDOW = 300_000;
const SCAN_OVERLAP = 512;

let wantReplace = false;
/** Whether the replace row is shown. Remembered while the app is open. */
let replaceVisible = true;
const replaceListeners = new Set<() => void>();

/** Asks the (next or current) search panel to show its replace row. */
export function requestReplace(): void {
  wantReplace = true;
  replaceListeners.forEach((l) => l());
}

function SearchPanel({ view, subscribe }: { view: EditorView; subscribe: (listener: () => void) => () => void }) {
  const initial = useMemo(() => {
    const existing = getSearchQuery(view.state);
    const selection = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
    const seeded = selection && !selection.includes('\n') && selection.length < 200 ? selection : existing.search;
    return { ...existing, search: seeded };
  }, [view]);

  const [text, setText] = useState(initial.search);
  const [replacement, setReplacement] = useState(initial.replace);
  const [caseSensitive, setCaseSensitive] = useState(initial.caseSensitive);
  const [wholeWord, setWholeWord] = useState(initial.wholeWord);
  const [regexp, setRegexp] = useState(initial.regexp);
  const [showReplace, setShowReplaceState] = useState(wantReplace || replaceVisible);
  const setShowReplace = (next: boolean | ((current: boolean) => boolean)) =>
    setShowReplaceState((current) => {
      replaceVisible = typeof next === 'function' ? next(current) : next;
      return replaceVisible;
    });
  const findRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  // Re-render when the editor's document or selection changes.
  const epoch = useSyncExternalStore(subscribe, () => view.state);

  useEffect(() => {
    wantReplace = false;
    const onReplace = () => {
      wantReplace = false;
      setShowReplace(true);
      requestAnimationFrame(() => replaceRef.current?.focus());
    };
    replaceListeners.add(onReplace);
    findRef.current?.select();
    return () => {
      replaceListeners.delete(onReplace);
    };
  }, []);

  const query = useMemo(
    () => new SearchQuery({ search: text, replace: replacement, caseSensitive, wholeWord, regexp }),
    [text, replacement, caseSensitive, wholeWord, regexp],
  );

  useEffect(() => {
    if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) });
  }, [query, view]);

  const doc = epoch.doc;
  const [matches, setMatches] = useState<number[]>([]);
  const [counting, setCounting] = useState(false);

  // Count matches in time-boxed slices so a huge file never blocks typing.
  useEffect(() => {
    if (!text || !query.valid) {
      setMatches([]);
      setCounting(false);
      return;
    }
    const found: number[] = [];
    let from = 0;
    let timer = 0;
    const scan = () => {
      const deadline = performance.now() + 8;
      while (from < doc.length && found.length < MATCH_LIMIT) {
        const to = Math.min(doc.length, from + SCAN_WINDOW);
        // Overlap the windows so a match straddling a boundary is still seen.
        const cursor = query.getCursor(doc, Math.max(0, from - SCAN_OVERLAP), to);
        for (let step = cursor.next(); !step.done && found.length < MATCH_LIMIT; step = cursor.next()) {
          if (!found.length || step.value.from > found[found.length - 1]) found.push(step.value.from);
        }
        from = to;
        if (performance.now() > deadline && from < doc.length) {
          setMatches(found.slice());
          timer = window.setTimeout(scan, 0);
          return;
        }
      }
      setMatches(found.slice());
      setCounting(false);
    };
    setCounting(true);
    scan();
    return () => clearTimeout(timer);
  }, [doc, query, text]);

  const head = epoch.selection.main.from;
  const current = matches.indexOf(head);
  const invalid = !!text && !query.valid;
  const total = matches.length >= MATCH_LIMIT ? `${MATCH_LIMIT}+` : `${matches.length}${counting ? '…' : ''}`;
  const count = !text
    ? ''
    : invalid
      ? 'Invalid pattern'
      : !matches.length
        ? counting
          ? 'Searching…'
          : 'No results'
        : current >= 0
          ? `${current + 1} of ${total}`
          : `${total} ${matches.length === 1 && !counting ? 'result' : 'results'}`;
  const nothing = !!text && !counting && !matches.length;

  const close = () => {
    closeSearchPanel(view);
    view.focus();
  };

  return (
    <div
      className="search"
      data-testid="search-panel"
      onKeyDown={(e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        } else if (mod && e.key.toLowerCase() === 'h') {
          e.preventDefault();
          setShowReplace(true);
          requestAnimationFrame(() => replaceRef.current?.select());
        } else if (mod && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          findRef.current?.select();
        } else if (e.key === 'F3') {
          e.preventDefault();
          (e.shiftKey ? findPrevious : findNext)(view);
        }
        e.stopPropagation();
      }}
    >
      <button
        type="button"
        className={`fo-ib fo-ib-sm search-toggle${showReplace ? ' is-open' : ''}`}
        aria-label={showReplace ? 'Hide replace' : 'Show replace'}
        data-tip={showReplace ? 'Hide replace' : 'Show replace'}
        onClick={() => setShowReplace((v) => !v)}
      >
        <ChevronRight size={14} />
      </button>
      <div className="search-rows">
        <div className="search-row">
          <div className={`search-field${invalid || nothing ? ' is-empty' : ''}`}>
            <input
              ref={findRef}
              main-field="true"
              aria-label="Find"
              placeholder="Find"
              spellCheck={false}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.shiftKey ? findPrevious : findNext)(view);
                }
              }}
            />
            <span className="search-count num">{count}</span>
            <button type="button" className={`search-opt${caseSensitive ? ' is-on' : ''}`} aria-pressed={caseSensitive} aria-label="Match case" data-tip="Match case" onClick={() => setCaseSensitive((v) => !v)}>
              <CaseSensitive size={15} />
            </button>
            <button type="button" className={`search-opt${wholeWord ? ' is-on' : ''}`} aria-pressed={wholeWord} aria-label="Whole word" data-tip="Whole word" onClick={() => setWholeWord((v) => !v)}>
              <WholeWord size={15} />
            </button>
            <button type="button" className={`search-opt${regexp ? ' is-on' : ''}`} aria-pressed={regexp} aria-label="Regular expression" data-tip="Regular expression" onClick={() => setRegexp((v) => !v)}>
              <Regex size={14} />
            </button>
          </div>
          <button type="button" className="fo-ib fo-ib-sm" aria-label="Previous match" data-tip="Previous" data-tip-key="Shift+Enter" disabled={!matches.length} onClick={() => findPrevious(view)}>
            <ArrowUp size={15} />
          </button>
          <button type="button" className="fo-ib fo-ib-sm" aria-label="Next match" data-tip="Next" data-tip-key="Enter" disabled={!matches.length} onClick={() => findNext(view)}>
            <ArrowDown size={15} />
          </button>
          <button type="button" className="fo-ib fo-ib-sm search-close" aria-label="Close search" data-tip="Close" data-tip-key="Esc" onClick={close}>
            <X size={15} />
          </button>
        </div>
        {showReplace && (
          <div className="search-row">
            <div className="search-field">
              <input
                ref={replaceRef}
                aria-label="Replace with"
                placeholder="Replace with"
                spellCheck={false}
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    (e.ctrlKey || e.metaKey ? replaceAll : replaceNext)(view);
                  }
                }}
              />
            </div>
            <button type="button" className="fo-btn search-btn" disabled={!matches.length} data-tip="Replace this match" data-tip-key="Enter" onClick={() => replaceNext(view)}>
              Replace
            </button>
            <button type="button" className="fo-btn search-btn" disabled={!matches.length} data-tip="Replace every match" data-tip-key="Ctrl+Enter" onClick={() => replaceAll(view)}>
              Replace all
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** CodeMirror panel factory: hosts the React search UI inside the editor. */
export function createSearchPanel(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'search-host';
  let root: Root | null = null;
  const listeners = new Set<() => void>();
  return {
    dom,
    top: true,
    mount() {
      root = createRoot(dom);
      root.render(
        <SearchPanel
          view={view}
          subscribe={(l) => {
            listeners.add(l);
            return () => listeners.delete(l);
          }}
        />,
      );
    },
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) listeners.forEach((l) => l());
    },
    destroy() {
      const dying = root;
      root = null;
      queueMicrotask(() => dying?.unmount());
    },
  };
}
