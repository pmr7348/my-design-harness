import { GymDetail } from "./screens/gym-detail/GymDetail";
import { GymList } from "./screens/gym-list/GymList";

export default function App() {
  const screen = location.pathname.split("/").filter(Boolean)[0];
  return screen === "gym-detail" ? <GymDetail /> : <GymList />;
}
