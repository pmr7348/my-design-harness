import "./GymCard.css";

type Props = { name: string; cta: string };

export function GymCard({ name, cta }: Props) {
  return (
    <article className="gym-card">
      <h2>{name}</h2>
      <span>{cta}</span>
    </article>
  );
}
