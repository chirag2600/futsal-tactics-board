import { forwardRef, useState } from "react";
import { Arrow as KArrow, Circle, Group, Layer, Line, Rect, Shape, Stage, Text } from "react-konva";
import type Konva from "konva";
import { COURT, clamp, clampToPitch, distance, TOTAL, toMeters, toPx, type Viewport } from "../model/court";
import type { Arrow, Board, Frame, Player, Point } from "../model/types";
import type { Mode } from "../store/boardStore";

const COLORS = {
  grass: "#1f7a4d",
  grassDark: "#1a6b43",
  line: "rgba(255,255,255,0.9)",
  home: "#2563eb",
  homeKeeper: "#0891b2",
  away: "#dc2626",
  awayKeeper: "#ea580c",
  run: "#ffffff",
  pass: "#facc15",
  selected: "#f472b6",
};

const SHORT: Record<Player["role"], string> = { GK: "GK", FIXO: "FX", ALA_L: "AL", ALA_R: "AR", PIVOT: "PV" };

/** Arrow ends snap to a token when they land this close to it (metres). */
const SNAP_RADIUS = 1.2;

export function snapToToken(point: Point, board: Board): Point {
  let best: Point | null = null;
  let bestDistance = SNAP_RADIUS;
  for (const p of board.players) {
    const d = distance(p, point);
    if (d < bestDistance) {
      best = { x: p.x, y: p.y };
      bestDistance = d;
    }
  }
  return best ?? point;
}

interface PitchProps {
  board: Board;
  preview: Frame | null;
  viewport: Viewport;
  mode: Mode;
  selectedArrowId: string | null;
  locked: boolean;
  onMovePlayer: (id: string, to: Point) => void;
  onMoveBall: (to: Point) => void;
  onAddArrow: (kind: "run" | "pass", from: Point, to: Point) => void;
  onSelectArrow: (id: string | null) => void;
}

function CourtMarkings({ v }: { v: Viewport }) {
  const s = v.scale;
  const o = COURT.margin * s;
  const L = COURT.length * s;
  const W = COURT.width * s;
  const stroke = Math.max(1.5, s * 0.08);
  const stripes = Array.from({ length: 8 }, (_, i) => i);

  return (
    <Group listening={false}>
      <Rect width={TOTAL.width * s} height={TOTAL.height * s} fill={COLORS.grassDark} />
      {stripes.map((i) => (
        <Rect key={i} x={o + (i * L) / 8} y={o} width={L / 8} height={W} fill={i % 2 ? COLORS.grass : COLORS.grassDark} />
      ))}
      <Rect x={o} y={o} width={L} height={W} stroke={COLORS.line} strokeWidth={stroke} />
      <Line points={[o + L / 2, o, o + L / 2, o + W]} stroke={COLORS.line} strokeWidth={stroke} />
      <Circle x={o + L / 2} y={o + W / 2} radius={COURT.centerCircleRadius * s} stroke={COLORS.line} strokeWidth={stroke} />
      <Circle x={o + L / 2} y={o + W / 2} radius={stroke * 1.5} fill={COLORS.line} />
      {[0, 1].map((side) => {
        // Futsal penalty area: quarter circles of 6 m around each post, joined by a short straight line.
        const goalX = side === 0 ? o : o + L;
        const dir = side === 0 ? 1 : -1;
        const topPost = o + (W - COURT.goalWidth * s) / 2;
        const bottomPost = topPost + COURT.goalWidth * s;
        const r = COURT.penaltyRadius * s;
        return (
          <Group key={side}>
            <Shape
              sceneFunc={(ctx, shape) => {
                ctx.beginPath();
                if (dir === 1) {
                  ctx.arc(goalX, topPost, r, -Math.PI / 2, 0, false);
                  ctx.lineTo(goalX + r, bottomPost);
                  ctx.arc(goalX, bottomPost, r, 0, Math.PI / 2, false);
                } else {
                  ctx.arc(goalX, topPost, r, -Math.PI / 2, -Math.PI, true);
                  ctx.lineTo(goalX - r, bottomPost);
                  ctx.arc(goalX, bottomPost, r, Math.PI, Math.PI / 2, true);
                }
                ctx.strokeShape(shape);
              }}
              stroke={COLORS.line}
              strokeWidth={stroke}
            />
            <Circle x={goalX + dir * COURT.penaltySpot * s} y={o + W / 2} radius={stroke * 1.3} fill={COLORS.line} />
            <Circle x={goalX + dir * COURT.secondPenaltySpot * s} y={o + W / 2} radius={stroke * 1.3} fill={COLORS.line} />
            <Rect
              x={dir === 1 ? goalX - s : goalX}
              y={topPost}
              width={s}
              height={COURT.goalWidth * s}
              stroke={COLORS.line}
              strokeWidth={stroke}
              fill="rgba(255,255,255,0.15)"
            />
          </Group>
        );
      })}
    </Group>
  );
}

function ArrowShape({ arrow, v, selected, onSelect }: { arrow: Arrow; v: Viewport; selected: boolean; onSelect?: () => void }) {
  const a = toPx(arrow.from, v);
  const b = toPx(arrow.to, v);
  const color = selected ? COLORS.selected : arrow.kind === "pass" ? COLORS.pass : COLORS.run;
  return (
    <KArrow
      points={[a.x, a.y, b.x, b.y]}
      stroke={color}
      fill={color}
      strokeWidth={Math.max(2, v.scale * 0.14)}
      pointerLength={v.scale * 0.6}
      pointerWidth={v.scale * 0.5}
      dash={arrow.kind === "run" ? [v.scale * 0.5, v.scale * 0.3] : undefined}
      hitStrokeWidth={Math.max(12, v.scale * 0.8)}
      onClick={onSelect}
      onTap={onSelect}
      opacity={0.95}
    />
  );
}

export const Pitch = forwardRef<Konva.Stage, PitchProps>(function Pitch(props, ref) {
  const { board, preview, viewport: v, mode, selectedArrowId, locked } = props;
  const [draft, setDraft] = useState<{ from: Point; to: Point } | null>(null);
  const width = TOTAL.width * v.scale;
  const height = TOTAL.height * v.scale;
  const tokenRadius = Math.max(9, v.scale * 0.75);
  const canDrag = mode === "select" && !locked;

  const positionOf = (p: Player): Point => preview?.players[p.id] ?? p;
  const ball = preview?.ball ?? board.ball;

  // Keeps a dragged token inside the stage.
  const bound = (pos: Konva.Vector2d): Konva.Vector2d => ({
    x: clamp(pos.x, tokenRadius, width - tokenRadius),
    y: clamp(pos.y, tokenRadius, height - tokenRadius),
  });

  const pointerMeters = (e: Konva.KonvaEventObject<PointerEvent>): Point | null => {
    const pos = e.target.getStage()?.getPointerPosition();
    return pos ? toMeters(pos, v) : null;
  };

  const drawing = mode !== "select" && !locked;

  return (
    <Stage
      ref={ref}
      width={width}
      height={height}
      style={{ touchAction: "none", cursor: drawing ? "crosshair" : "default" }}
      onPointerDown={(e) => {
        if (drawing) {
          const at = pointerMeters(e);
          if (at) {
            const from = snapToToken(at, board);
            setDraft({ from, to: from });
          }
        } else if (e.target === e.target.getStage() || e.target.getParent()?.name() === "court") {
          props.onSelectArrow(null);
        }
      }}
      onPointerMove={(e) => {
        if (!draft) return;
        const at = pointerMeters(e);
        if (at) setDraft({ ...draft, to: at });
      }}
      onPointerUp={() => {
        if (!draft) return;
        const to = mode === "pass" ? snapToToken(draft.to, board) : draft.to;
        if (distance(draft.from, to) > 0.8) props.onAddArrow(mode === "pass" ? "pass" : "run", draft.from, to);
        setDraft(null);
      }}
    >
      <Layer>
        <Group name="court">
          <CourtMarkings v={v} />
        </Group>
        {board.arrows.map((arrow) => (
          <ArrowShape
            key={arrow.id}
            arrow={arrow}
            v={v}
            selected={arrow.id === selectedArrowId}
            onSelect={mode === "select" ? () => props.onSelectArrow(arrow.id) : undefined}
          />
        ))}
        {draft && <ArrowShape arrow={{ id: "draft", kind: mode === "pass" ? "pass" : "run", ...draft }} v={v} selected={false} />}
        {board.players.map((player) => {
          const at = toPx(positionOf(player), v);
          const keeper = player.role === "GK";
          const fill =
            player.team === "home"
              ? keeper
                ? COLORS.homeKeeper
                : COLORS.home
              : keeper
                ? COLORS.awayKeeper
                : COLORS.away;
          return (
            <Group
              key={player.id}
              x={at.x}
              y={at.y}
              draggable={canDrag}
              dragBoundFunc={bound}
              listening={!drawing}
              onMouseEnter={(e) => canDrag && e.target.getStage()?.container().style.setProperty("cursor", "grab")}
              onMouseLeave={(e) => e.target.getStage()?.container().style.setProperty("cursor", drawing ? "crosshair" : "default")}
              onDragEnd={(e) => {
                const meters = clampToPitch(toMeters(e.target.position(), v));
                // Put the node exactly where the model will be, so view and state can't drift apart.
                e.target.position(toPx(meters, v));
                props.onMovePlayer(player.id, meters);
              }}
            >
              <Circle radius={tokenRadius} fill={fill} stroke="#ffffff" strokeWidth={2} shadowBlur={4} shadowOpacity={0.35} />
              <Text
                text={String(player.number)}
                fontSize={tokenRadius}
                fontStyle="bold"
                fill="#ffffff"
                width={tokenRadius * 2}
                height={tokenRadius * 2}
                offsetX={tokenRadius}
                offsetY={tokenRadius}
                align="center"
                verticalAlign="middle"
                listening={false}
              />
              <Text
                text={SHORT[player.role]}
                fontSize={Math.max(9, tokenRadius * 0.6)}
                fill="#ffffff"
                width={tokenRadius * 3}
                offsetX={tokenRadius * 1.5}
                y={tokenRadius + 2}
                align="center"
                listening={false}
              />
            </Group>
          );
        })}
        <Circle
          x={toPx(ball, v).x}
          y={toPx(ball, v).y}
          radius={Math.max(6, v.scale * 0.35)}
          fill="#ffffff"
          stroke="#111827"
          strokeWidth={2}
          draggable={canDrag}
          dragBoundFunc={bound}
          listening={!drawing}
          onDragEnd={(e) => {
            const meters = clampToPitch(toMeters(e.target.position(), v));
            e.target.position(toPx(meters, v));
            props.onMoveBall(meters);
          }}
        />
      </Layer>
    </Stage>
  );
});
