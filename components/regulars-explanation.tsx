import { AppText } from "@/components/shared";
import { makeStyles } from "@/theme";

export default function RegularsExplanation({
  onBrand = false,
}: {
  onBrand?: boolean;
}) {
  const styles = useStyles();
  return (
    <AppText
      variant="caption"
      tone="secondary"
      style={onBrand ? styles.onBrand : undefined}
    >
      A venue’s top three reviewers, with at least two published reviews there.
      Regulars standings are separate from Passport rank.
    </AppText>
  );
}
const useStyles = makeStyles((t) => ({
  onBrand: { color: t.colors.onHeaderBrand, opacity: 0.85 },
}));
