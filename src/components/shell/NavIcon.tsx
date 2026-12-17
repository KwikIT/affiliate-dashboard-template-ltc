"use client";
import { House, Money, UsersThree, ShoppingBagOpen, Gift, Bell, BookOpen, Gear, Lifebuoy, Wallet, type IconProps } from "@phosphor-icons/react";
const MAP: Record<string, React.ComponentType<IconProps>> = { house: House, money: Money, "users-three": UsersThree, "shopping-bag-open": ShoppingBagOpen, gift: Gift, bell: Bell, "book-open": BookOpen, gear: Gear, lifebuoy: Lifebuoy, wallet: Wallet };
export function NavIcon({ name, size = 18 }: { name: string; size?: number }) { const C = MAP[name] ?? House; return <C size={size} />; }
