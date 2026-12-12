import React from 'react';
import {
  BedDouble,
  Car,
  Coffee,
  Compass,
  Fuel,
  MoreHorizontal,
  ParkingCircle,
  Route,
  ShieldAlert,
  ShoppingBag,
  Ticket,
  Utensils,
} from 'lucide-react';
import { getCategoryMeta } from '@/lib/constants';

export function CategoryIcon({
  categoryName,
  className = 'h-4 w-4',
}: {
  categoryName: string;
  className?: string;
}) {
  const { iconKey } = getCategoryMeta(categoryName);
  const icons: Record<string, React.ComponentType<{ className?: string }>> = {
    car: Car,
    fuel: Fuel,
    utensils: Utensils,
    bed: BedDouble,
    coffee: Coffee,
    route: Route,
    parking: ParkingCircle,
    ticket: Ticket,
    shopping: ShoppingBag,
    compass: Compass,
    shield: ShieldAlert,
    more: MoreHorizontal,
  };
  const Icon = icons[iconKey] ?? MoreHorizontal;
  return <Icon className={className} />;
}
