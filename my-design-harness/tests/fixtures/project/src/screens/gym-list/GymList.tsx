import { useEffect, useState } from "react";
import { ActionButton, AppBar, Callout, Skeleton } from "@seed-design/react";
import { GymCard } from "../../components/custom/GymCard/GymCard";
import { t } from "../../lib/content";

type Gym = { id: string; name: string };

export function GymList() {
  const [gyms, setGyms] = useState<Gym[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/gyms")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setGyms, () => setFailed(true));
  }, []);

  if (failed)
    return (
      <div style={{ padding: "var(--seed-dimension-x4)" }}>
        <Callout>{t("screens.gym-list.error.description")}</Callout>
        <ActionButton>{t("screens.gym-list.error.retry")}</ActionButton>
      </div>
    );
  if (!gyms) return <Skeleton aria-label={t("screens.gym-list.loading.title")} />;
  if (!gyms.length)
    return (
      <>
        <AppBar title={t("screens.gym-list.empty.title")} />
        <ActionButton>{t("screens.gym-list.empty.change-date")}</ActionButton>
      </>
    );
  return (
    <>
      <AppBar title={t("screens.gym-list.default.title")} />
      {gyms.map((g) => (
        <GymCard key={g.id} name={g.name} cta={t("screens.gym-list.default.gym-card.cta")} />
      ))}
    </>
  );
}
