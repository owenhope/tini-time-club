import { View } from "react-native";
import Svg, {
  Circle,
  Path,
  Polygon,
  Text as SvgText,
  TSpan,
} from "react-native-svg";
import type { PassportStampShape } from "@/services/passportService";
import { makeStyles, useTheme } from "@/theme";

export type { PassportStampShape };

type PassportStampProps = {
  shape: PassportStampShape;
  milestone: number;
  pointAward: number;
  earned: boolean;
  label: string;
  appearance?: "default" | "profile";
  /**
   * Explicit edge length. Pass it whenever the stamp sits in a box narrower
   * than its default: Yoga derives the height from the unclamped width, so a
   * maxWidth-squeezed stamp stays 112pt tall and draws below its frame.
   */
  size?: number;
  accessibilityLabel?: string;
};

type StampGeometry =
  | { kind: "circle" }
  | { kind: "shield" }
  | { kind: "polygon"; sides: number; notched?: boolean };

const STAMP_GEOMETRY: Record<PassportStampShape, StampGeometry> = {
  locations: { kind: "circle" },
  martinis: { kind: "circle" },
  combination: { kind: "circle" },
  type_reviews: { kind: "circle" },
  spirit_reviews: { kind: "circle" },
  regulars: { kind: "polygon", sides: 18, notched: true },
  favorites: { kind: "shield" },
  comments: { kind: "polygon", sides: 8 },
  likes_received: { kind: "polygon", sides: 18, notched: true },
  shares: { kind: "polygon", sides: 8 },
  location_shares: { kind: "polygon", sides: 8 },
  invites: { kind: "polygon", sides: 12 },
  // The one-time First Steps profile stamps share a dodecagon silhouette.
  profile_photo: { kind: "polygon", sides: 12 },
  favorite_location: { kind: "polygon", sides: 12 },
  taste_profile: { kind: "polygon", sides: 12 },
  bio: { kind: "polygon", sides: 12 },
  home_city: { kind: "polygon", sides: 12 },
};

const FIRST_STEPS_SHAPES = new Set<PassportStampShape>([
  "profile_photo",
  "favorite_location",
  "taste_profile",
  "bio",
  "home_city",
]);

const polygonPoints = (sides: number, outer = 45, inner?: number) => {
  const count = inner ? sides * 2 : sides;
  return Array.from({ length: count }, (_, index) => {
    const radius = inner && index % 2 ? inner : outer;
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    return `${50 + Math.cos(angle) * radius},${50 + Math.sin(angle) * radius}`;
  }).join(" ");
};

// Keep each piece of stamp copy in a fixed vertical band. Wrapped labels begin
// at the same position as single-line labels and only grow downward, ensuring
// the count-to-label spacing never changes with the number of label lines.
const POINTS_BASELINE_Y = 27;
const MILESTONE_BASELINE_Y = 55;
const LABEL_BASELINE_Y = 69;
const LABEL_LINE_HEIGHT = 8;

function StampOutline({
  shape,
  earned,
  milestone,
  pointAward,
  label,
  onProfile,
}: {
  shape: PassportStampShape;
  earned: boolean;
  milestone: number;
  pointAward: number;
  label: string;
  onProfile: boolean;
}) {
  const { colors, typography } = useTheme();
  const displayLabel = (
    shape === "profile_photo" ? "profile picture" : label.replace(" · ", " ")
  ).toUpperCase();
  const words = displayLabel.split(/\s+/);
  const splitAt = Math.ceil(words.length / 2);
  const labelLines =
    displayLabel.length <= 10 || words.length === 1
      ? [displayLabel]
      : [words.slice(0, splitAt).join(" "), words.slice(splitAt).join(" ")];
  const isCombination = shape === "combination";
  const isLabelOnly = isCombination || FIRST_STEPS_SHAPES.has(shape);
  const textColor = onProfile ? colors.onHeaderBrand : colors.text;
  // Profile stamps sit on the purple brand surface, so their rings stay white
  // in both color schemes. The full Passport keeps the theme accent treatment.
  const outlineColor = onProfile ? colors.onHeaderBrand : colors.accent;
  const common = {
    fill: "transparent",
    stroke: outlineColor,
    strokeWidth: 1.8,
  };
  const inner = {
    fill: "transparent",
    stroke: common.stroke,
    strokeWidth: 0.7,
    opacity: 0.45,
  };

  const geometry = (
    inset: boolean,
    props: {
      fill: string;
      stroke: string;
      strokeWidth: number;
      opacity?: number;
    }
  ) => {
    const spec = STAMP_GEOMETRY[shape];
    if (spec.kind === "circle") {
      return <Circle cx="50" cy="50" r={inset ? 40 : 45} {...props} />;
    }
    if (spec.kind === "shield") {
      return (
        <Path
          d="M 14 7 H 86 Q 92 7 92 13 V 48 Q 92 78 50 95 Q 8 78 8 48 V 13 Q 8 7 14 7 Z"
          transform={inset ? "translate(5 5) scale(0.9)" : undefined}
          {...props}
        />
      );
    }
    return (
      <Polygon
        points={polygonPoints(
          spec.sides,
          inset ? 40 : 46,
          spec.notched ? (inset ? 36 : 41) : undefined
        )}
        {...props}
      />
    );
  };

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      opacity={earned ? 1 : 0.42}
    >
      {geometry(false, common)}
      {geometry(true, inner)}
      <SvgText
        x="50"
        y={POINTS_BASELINE_Y}
        fill={textColor}
        fontFamily={typography.label.fontFamily}
        fontWeight={typography.label.fontWeight}
        fontSize="8"
        textAnchor="middle"
      >
        {`+${pointAward} pts`}
      </SvgText>
      {!isLabelOnly ? (
        <SvgText
          x="50"
          y={MILESTONE_BASELINE_Y}
          fill={textColor}
          fontFamily={typography.title.fontFamily}
          fontWeight={typography.title.fontWeight}
          fontSize="22"
          textAnchor="middle"
        >
          {milestone}
        </SvgText>
      ) : null}
      <SvgText
        x="50"
        y={isLabelOnly ? (labelLines.length === 1 ? 59 : 54) : LABEL_BASELINE_Y}
        fill={textColor}
        fontFamily={typography.eyebrow.fontFamily}
        fontWeight={typography.eyebrow.fontWeight}
        fontSize={isLabelOnly ? "10" : "7"}
        letterSpacing={isLabelOnly ? "0.5" : "0.7"}
        textAnchor="middle"
      >
        {labelLines.map((line, index) => (
          <TSpan
            key={`${line}-${index}`}
            x="50"
            dy={index === 0 ? 0 : isLabelOnly ? 11 : LABEL_LINE_HEIGHT}
          >
            {line}
          </TSpan>
        ))}
      </SvgText>
    </Svg>
  );
}

export function PassportStamp({
  shape,
  milestone,
  pointAward,
  earned,
  label,
  appearance = "default",
  size,
  accessibilityLabel,
}: PassportStampProps) {
  const styles = useStyles();
  const onProfile = appearance === "profile";

  return (
    <View
      style={styles.container}
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
    >
      <View
        style={[
          styles.stamp,
          onProfile && styles.profileStamp,
          size !== undefined && { width: size },
        ]}
      >
        <View style={styles.outline}>
          <StampOutline
            shape={shape}
            earned={earned}
            milestone={milestone}
            pointAward={pointAward}
            label={label}
            onProfile={onProfile}
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  container: { width: "100%" as const, alignItems: "center" as const },
  stamp: {
    width: 112,
    maxWidth: "100%" as const,
    aspectRatio: 1,
    position: "relative" as const,
  },
  profileStamp: { width: 104 },
  outline: {
    position: "absolute" as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
}));
