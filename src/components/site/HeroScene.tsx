"use client";
import { Scene } from "../Scene";
import { GreetingBoard } from "./GreetingBoard";

const loadHero = () => import("@/three/hero");
const NOTHING = {};

export function HeroScene() {
  return (
    <Scene load={loadHero} props={NOTHING} className="scene--hero">
      <GreetingBoard />
    </Scene>
  );
}
