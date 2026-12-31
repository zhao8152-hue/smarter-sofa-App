import { useRef, useState, useEffect } from 'react';
import { Camera, Trash2, ZoomIn, ZoomOut, Move } from 'lucide-react';
import { t } from '../i18n';
import type { AppState } from '../types';

type User = AppState['user'];
export function Portrait({ user }: { user: User }) {
  const [broken, setBroken] = useState('');
  const src = user.avatar;
  if (src && broken !== src && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/i.test(src))
    return <img key={src} alt="" src={src} referrerPolicy="no-referrer" onError={() => setBroken(src)} />;
  return <>{Array.from(user.name.trim())[0]?.toUpperCase() || '·'}</>;
}

const initial = { zoom: 1, x: 0, y: 0 };
function fit(image: HTMLImageElement, view: typeof initial) {
  const scale = view.zoom / Math.min(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * scale,
    height = image.naturalHeight * scale;
  const limit = (n: number, len: number) => Math.max((1 - len) / 2, Math.min((len - 1) / 2, n));
  const x = limit(view.x, width),
    y = limit(view.y, height);
  return { x, y, width, height, left: (1 - width) / 2 + x, top: (1 - height) / 2 + y };
}

export function Profile({
  user,
  language: l,
  save,
}: {
  user: User;
  language: string;
  save: (next: User) => void;
}) {
  const [draft, setDraft] = useState(user);
  const [image, setImage] = useState<HTMLImageElement>();
  const [view, setView] = useState(initial);
  const picker = useRef<HTMLInputElement>(null);
  const drag = useRef<{ id: number; x: number; y: number }>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const current = useRef(0);
  useEffect(
    () => () => {
      current.current++;
    },
    [],
  );
  const bounds = image && fit(image, view);
  async function pick(file: File) {
    const token = ++current.current;
    setBusy(true);
    setError(false);
    const url = URL.createObjectURL(file);
    try {
      if (file.type === 'image/svg+xml' || file.size > 20 * 1024 * 1024) throw Error();
      const next = new Image();
      next.src = url;
      await next.decode();
      if (!next.naturalWidth || !next.naturalHeight) throw Error();
      if (token === current.current) {
        setImage(next);
        setView(initial);
      }
    } catch {
      if (token === current.current) setError(true);
    } finally {
      URL.revokeObjectURL(url);
      if (token === current.current) setBusy(false);
    }
  }
  function submit() {
    let avatar = draft.avatar;
    if (image && bounds) {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 384;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#f2e6da';
        ctx.fillRect(0, 0, 384, 384);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, bounds.left * 384, bounds.top * 384, bounds.width * 384, bounds.height * 384);
        avatar = c.toDataURL('image/jpeg', 0.87);
      } catch {
        setError(true);
        return;
      }
    }
    save({ name: draft.name.trim(), avatar });
  }
  return (
    <form
      className="profile-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="portrait-picker">
        {image && bounds ? (
          <div
            className="avatar crop"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const size = e.currentTarget.clientWidth;
              drag.current = {
                id: e.pointerId,
                x: e.clientX / size - bounds.x,
                y: e.clientY / size - bounds.y,
              };
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const size = e.currentTarget.clientWidth;
              const { x, y } = fit(image, { ...view, x: e.clientX / size - d.x, y: e.clientY / size - d.y });
              setView({ ...view, x, y });
            }}
          >
            <canvas
              width="384"
              height="384"
              ref={(node) => {
                if (!node) return;
                const ctx = node.getContext('2d')!;
                ctx.clearRect(0, 0, 384, 384);
                ctx.drawImage(
                  image,
                  bounds.left * 384,
                  bounds.top * 384,
                  bounds.width * 384,
                  bounds.height * 384,
                );
              }}
            />
          </div>
        ) : (
          <div className="avatar">
            <Portrait user={draft} />
          </div>
        )}
        {image && (
          <>
            <small>
              <Move size={14} />
              {t(l, 'moveAvatar')}
            </small>
            <div className="row crop-scale">
              <ZoomOut size={18} />
              <input
                type="range"
                aria-label={t(l, 'zoomPhoto')}
                min={1}
                max={3}
                step={0.01}
                value={view.zoom}
                onChange={(e) => {
                  const zoom = e.target.valueAsNumber;
                  const { x, y } = fit(image, {
                    zoom,
                    x: (view.x * zoom) / view.zoom,
                    y: (view.y * zoom) / view.zoom,
                  });
                  setView({ x, y, zoom });
                }}
              />
              <ZoomIn size={18} />
            </div>
          </>
        )}
        <div className="photo-actions">
          <button type="button" className="text-btn" disabled={busy} onClick={() => picker.current?.click()}>
            <Camera size={18} />
            {t(l, 'pickPhoto')}
          </button>
          {(image || draft.avatar) && (
            <button
              type="button"
              className="text-btn"
              disabled={busy}
              onClick={() => {
                setImage(undefined);
                setDraft({ ...draft, avatar: '' });
                setError(false);
              }}
            >
              <Trash2 size={16} />
              {t(l, 'removePhoto')}
            </button>
          )}
        </div>
        <input
          type="file"
          hidden
          ref={picker}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void pick(file);
          }}
        />
        {error && <p role="alert">{t(l, 'photoError')}</p>}
      </div>
      <label>
        {t(l, 'username')}
        <input
          required
          maxLength={30}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <button className="primary" disabled={!draft.name.trim() || busy}>
        {t(l, 'save')}
      </button>
    </form>
  );
}
