import type { MediaRef, Product } from "./domain/model";

export interface ProductThumbCellProps {
  name: string;
  category: string;
  palette: Product["palette"];
  cover: MediaRef | null;
  /** Object URL of the cover blob; undefined when the blob is not loaded/available. */
  coverUrl?: string;
  /** True when the cover blob is absent or evicted from image storage. */
  isMissing: boolean;
  onAddImage: () => void;
  onReupload: () => void;
}

/**
 * P2-8 / VS-IMG-01: product table name cell with its 42×42 thumbnail.
 * An <img> is rendered only when a live blob URL exists and the blob is not
 * flagged missing; otherwise the palette monogram (fixed 42×42 box) is shown,
 * plus the structured `.thumb-missing-badge` when the cover blob is gone.
 */
export function ProductThumbCell({
  name,
  category,
  palette,
  cover,
  coverUrl,
  isMissing,
  onAddImage,
  onReupload,
}: ProductThumbCellProps) {
  const showImage = Boolean(cover && coverUrl && !isMissing);
  return (
    <div className="product-name-cell">
      {showImage && cover ? (
        <img
          className="product-thumb product-thumb-img"
          src={coverUrl}
          alt={cover.alt}
          width={42}
          height={42}
        />
      ) : (
        <div className="product-thumb-wrap">
          <div className={`product-thumb palette-${palette}`} aria-hidden="true">
            {name[0]}
          </div>
        </div>
      )}
      <div>
        <strong>{name}</strong>
        <span>{category}</span>
        {!cover && (
          <div>
            <button
              type="button"
              className="thumb-action-link"
              aria-label={`给 ${name} 补图`}
              onClick={onAddImage}
            >
              补图
            </button>
          </div>
        )}
        {isMissing && (
          <div className="thumb-missing-badge" role="status">
            <span>图片文件缺失</span>
            <button
              type="button"
              className="thumb-action-link"
              aria-label={`重新上传 ${name} 的图片`}
              onClick={onReupload}
            >
              重新上传
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
