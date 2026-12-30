import { ArrangementOverlay } from '../builder/ArrangementControls';
import type { CanvasPreview } from '../builder/arrange';
import type { ObservatoryCanvasGridClick } from '@/modules/observatory/engine/selection';
import type { ObservatoryCameraState } from '@/modules/observatory/engine/scenes/OfficeScene';
import styles from './ObservatoryGameCanvas.module.css';
import { cameraProjection } from '../engine/rendering/cameraProjection';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import {
  observatoryAssetSourceSize,
  observatoryObjectVisibleBounds,
  swapCenteredBounds,
} from '../engine/world/objectGeometry';
import { type ObservatoryGameCanvasProps } from './ObservatoryGameCanvas';

export function PlacementOverlay({
  cameraView,
  tile,
  dropTile,
  dropHint,
  dropPreview,
  placementPreview,
  batchObjects,
  arrangementActions,
  doorwayPreview,
  walkabilityCells,
}: Pick<
  ObservatoryGameCanvasProps,
  'placementPreview' | 'batchObjects' | 'arrangementActions' | 'doorwayPreview' | 'walkabilityCells'
> & {
  cameraView: ObservatoryCameraState;
  tile: number;
  dropTile: ObservatoryCanvasGridClick | null;
  dropHint?: string | null;
  dropPreview?: CanvasPreview | null;
}) {
  const { left, top, unit, pixelLeft, pixelTop } = cameraProjection(cameraView, tile);
  return (
    <>
      {' '}
      {(arrangementActions || placementPreview) && (
        <ArrangementOverlay
          view={cameraView}
          tile={tile}
          plan={placementPreview}
          actions={arrangementActions}
        />
      )}
      {batchObjects?.length || dropTile ? (
        <div className={styles.placementLayer} aria-hidden>
          {[
            ...(arrangementActions ? [] : (batchObjects ?? [])),
            ...(dropTile && !dropPreview
              ? [{ id: 'drop', position: dropTile, size: undefined }]
              : []),
          ].map(({ id, position, size }) => (
            <div
              key={id}
              style={{
                position: 'absolute',
                left: left(position.x),
                top: top(position.y),
                width: (size?.width ?? 1) * unit,
                height: (size?.height ?? 1) * unit,
                outline: '2px solid #0f766e',
                background: '#2dd4bf44',
              }}
            />
          ))}
        </div>
      ) : null}
      {walkabilityCells || doorwayPreview || placementPreview?.blocked?.length ? (
        <div className={styles.placementLayer} aria-hidden="true">
          {[
            {
              cells: placementPreview?.blocked ?? [],
              background: '#ef444466',
              border: '2px dashed #dc2626',
            },
            {
              cells: walkabilityCells ?? [],
              background: '#14b8a633',
              border: '1px solid #0d948866',
            },
            {
              cells: doorwayPreview?.issue ? [doorwayPreview.point] : [],
              background: '#ef444452',
              border: '2px dashed #dc2626',
            },
            {
              cells: doorwayPreview?.proposed
                ? [doorwayPreview.entrance, doorwayPreview.landing]
                : [],
              background: '#2dd4bf70',
              border: '2px solid #0f766e',
            },
          ].map(({ cells, background, border }) =>
            cells.map((point) => (
              <div
                key={`${point.x}:${point.y}`}
                style={{
                  position: 'absolute',
                  left: left(point.x),
                  top: top(point.y),
                  width: unit,
                  height: unit,
                  background,
                  border,
                }}
              />
            ))
          )}
        </div>
      ) : null}
      {dropPreview && dropHint && dropTile && (
        <div
          role="status"
          style={{
            position: 'absolute',
            pointerEvents: 'none',
            zIndex: 10,
            padding: '6px 9px',
            borderRadius: 6,
            fontSize: 13,
            maxWidth: 'min(285px, 85%)',
            color: 'white',
            background: dropPreview.valid ? '#115e59' : '#991b1b',
            left: `clamp(8px, ${left(dropTile.x)}px, 100% - 308px)`,
            top: `clamp(8px, ${top(dropTile.y + 1) + 8}px, 100% - 72px)`,
          }}
        >
          {dropHint}
        </div>
      )}
      {placementPreview && cameraView ? (
        <div className={styles.placementLayer} aria-hidden="true">
          {[...placementPreview.objects]
            .sort((a, b) => (a.render?.depth ?? 18) - (b.render?.depth ?? 18))
            .map((object) => {
              const asset = getOfficeAssets().get(object.assetId);
              if (!asset) return null;
              const visible = observatoryObjectVisibleBounds(object, asset, tile);
              const bounds =
                (object.render?.quarterTurns ?? 0) % 2 ? swapCenteredBounds(visible) : visible;
              const source = observatoryAssetSourceSize(asset);
              const size = object.render?.sizePx ?? source;
              const crop = object.render?.sourceCrop;
              return (
                <div
                  key={object.id}
                  style={{
                    position: 'absolute',
                    left: pixelLeft(bounds.x),
                    top: pixelTop(bounds.y),
                    width: bounds.width * cameraView.zoom,
                    height: bounds.height * cameraView.zoom,
                    transform: object.render?.quarterTurns
                      ? `rotate(${object.render.quarterTurns * 90}deg)`
                      : undefined,
                    overflow: 'hidden',
                    outline: placementPreview.boxes?.length
                      ? undefined
                      : `2px solid ${placementPreview.valid ? '#16a34a' : '#dc2626'}`,
                    background: placementPreview.boxes?.length
                      ? undefined
                      : placementPreview.valid
                        ? '#22c55e22'
                        : '#ef444433',
                    opacity: 0.75,
                  }}
                >
                  {/* Native crops are previewed with the same source scale as Phaser. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt=""
                    src={asset.source.uri}
                    draggable={false}
                    style={{
                      position: 'absolute',
                      maxWidth: 'none',
                      // Keep the sheet at native size and clip its first
                      // frame instead of squeezing the entire animation.
                      width: asset.animation ? 'auto' : size.width * cameraView.zoom,
                      height: asset.animation ? 'auto' : size.height * cameraView.zoom,
                      transformOrigin: 'top left',
                      transform: asset.animation
                        ? `scale(${(size.width * cameraView.zoom) / source.width}, ${(size.height * cameraView.zoom) / source.height})`
                        : undefined,
                      left: ((-(crop?.x ?? 0) * size.width) / source.width) * cameraView.zoom,
                      top: ((-(crop?.y ?? 0) * size.height) / source.height) * cameraView.zoom,
                    }}
                  />
                </div>
              );
            })}
        </div>
      ) : null}
    </>
  );
}
