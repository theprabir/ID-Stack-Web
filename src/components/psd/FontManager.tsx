import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Type, Trash2, Loader2, RefreshCw } from 'lucide-react';
import {
  importFontFiles,
  removeFont,
  restoreFontsFromStorage,
  refreshInstalledFonts,
  listCatalogFamilies,
  installedFontCount,
  subscribeToFonts,
  isSupportedFontFile,
} from '@/services/fontService';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

/** Re-render when the font catalog or loaded faces change. */
function useFontCatalogVersion(): number {
  const version = useSyncExternalStore(
    subscribeToFonts,
    () => listCatalogFamilies().map((entry) => `${entry.family}:${entry.faces.length}`).join('|'),
    () => ''
  );
  return version.length;
}

/**
 * Font manager panel. Installed fonts are discovered automatically from
 * Windows, so no upload is required. Rows show the font's internal family and
 * style names — never the font file name. Upload is only a fallback.
 */
export function FontManager(): JSX.Element {
  useFontCatalogVersion();
  const families = listCatalogFamilies();
  const [isRestoring, setIsRestoring] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [filter, setFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void restoreFontsFromStorage()
      .then(() => refreshInstalledFonts(true))
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFiles = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    setIsImporting(true);
    setNotice(null);
    try {
      const supported = Array.from(files).filter(isSupportedFontFile);
      const imported = await importFontFiles(supported);
      const skipped = files.length - imported.length;
      const parts: string[] = [];
      if (imported.length > 0) parts.push(`Loaded from device: ${imported.join(', ')}`);
      if (skipped > 0) parts.push(`${skipped} file(s) skipped (unsupported or invalid)`);
      setNotice(parts.join(' · ') || null);
    } finally {
      setIsImporting(false);
    }
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsDragging(false);
    void handleFiles(event.dataTransfer.files);
  };

  const needle = filter.trim().toLowerCase();
  const visible = needle
    ? families.filter(
        (entry) =>
          entry.family.toLowerCase().includes(needle) ||
          entry.faces.some((face) => face.style.toLowerCase().includes(needle))
      )
    : families;

  return (
    <section
      className="rounded-lg border bg-surface-panel p-4 transition-colors duration-300"
      aria-labelledby="font-manager-title"
    >
      <div className="mb-3 flex items-center gap-2">
        <Type className="h-5 w-5 text-primary" aria-hidden="true" />
        <h2 id="font-manager-title" className="text-sm font-semibold">
          Fonts
        </h2>
        <span className="ml-auto text-[11px] text-muted-foreground">
          {installedFontCount()} installed faces
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 text-muted-foreground"
          onClick={() => void refreshInstalledFonts(true)}
          aria-label="Refresh installed fonts"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      <input
        type="search"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="Search font name or style"
        aria-label="Search installed fonts"
        className="mb-2 w-full rounded-md border bg-surface-card px-2 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div
        role="button"
        tabIndex={0}
        aria-label="Upload fallback font files or drop them here"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          inputRef.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed p-3 text-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          isDragging
            ? 'border-primary bg-primary/5'
            : 'border-border text-muted-foreground hover:border-primary/50 hover:bg-accent/5 hover:text-foreground'
        )}
      >
        {isImporting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Type className="h-4 w-4" aria-hidden="true" />
        )}
        <span>Optional: upload a missing font file</span>
        <span className="text-[11px] text-muted-foreground">.ttf, .otf, .ttc, .woff, .woff2</span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".ttf,.otf,.ttc,.otc,.woff,.woff2"
          className="hidden"
          onChange={(event) => {
            void handleFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      {isRestoring ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Reading installed fonts…
        </p>
      ) : visible.length > 0 ? (
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
          {visible.slice(0, 200).map((entry) => (
            <li
              key={entry.family}
              className="rounded border bg-surface-card px-2 py-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{entry.family}</span>
                {entry.faces.some((face) => face.source === 'uploaded') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 shrink-0 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => void removeFont(entry.family)}
                    aria-label={`Remove uploaded font ${entry.family}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                {entry.faces.map((face) => (
                  <span
                    key={`${face.style}-${face.weight}-${face.italic ? 'i' : 'n'}`}
                    className="rounded bg-surface-panel px-1.5 py-0.5"
                  >
                    {face.style}
                    {face.italic ? ' · Italic' : ''}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          {needle ? 'No font matches this search.' : 'No installed fonts were found.'}
        </p>
      )}

      {visible.length > 200 && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Showing 200 of {visible.length} families. Search to narrow the list.
        </p>
      )}

      {notice && (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
