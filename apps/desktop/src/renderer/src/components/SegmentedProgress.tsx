import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clampProgress } from '@yomu/core/progress';

/**
 * The Yomu segmented meter. Segments are a repeating gradient, so track and
 * fill always line up regardless of width. Pass `onSeek` to make it draggable.
 */
export function SegmentedProgress({
  progress,
  label = 'Progress',
  valueText,
  onSeek,
  step = 0.05,
  className = '',
}: {
  progress: number;
  label?: string;
  valueText?: string;
  onSeek?: (progress: number) => void;
  step?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<number>();
  const fraction = preview ?? clampProgress(progress);

  const at = (event: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    return clampProgress((event.clientX - box.left) / Math.max(1, box.width));
  };
  const keyDown = (event: KeyboardEvent) => {
    const delta = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
    }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onSeek?.(clampProgress(progress + delta));
  };

  return (
    <div
      ref={ref}
      className={`segmented ${onSeek ? 'seekable' : ''} ${className}`}
      role={onSeek ? 'slider' : 'progressbar'}
      tabIndex={onSeek ? 0 : undefined}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      aria-valuetext={valueText}
      onKeyDown={onSeek ? keyDown : undefined}
      onPointerDown={
        onSeek
          ? (event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setPreview(at(event));
            }
          : undefined
      }
      onPointerMove={
        onSeek
          ? (event) => preview !== undefined && setPreview(at(event))
          : undefined
      }
      onPointerUp={
        onSeek
          ? (event) => {
              onSeek(at(event));
              setPreview(undefined);
            }
          : undefined
      }
      onPointerCancel={() => setPreview(undefined)}
    >
      <div className="segmented-track">
        <div
          className="segmented-fill"
          style={{ width: `${fraction * 100}%` }}
        />
      </div>
      {onSeek ? (
        <div
          className="segmented-cursor"
          style={{ left: `${fraction * 100}%` }}
        />
      ) : null}
    </div>
  );
}
