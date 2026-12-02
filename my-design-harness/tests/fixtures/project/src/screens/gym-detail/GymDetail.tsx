import { ActionButton, AppBar } from "@seed-design/react";
import { t } from "../../lib/content";

export function GymDetail() {
  return (
    <section style={{ gap: 0, color: "var(--seed-color-fg-neutral)" }}>
      <AppBar title={t("screens.gym-detail.default.title")} />
      <ActionButton>{t("screens.gym-detail.default.book")}</ActionButton>
    </section>
  );
}
