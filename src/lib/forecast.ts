import { addDays } from "./format";
import type { ForecastBlock, Room, RoomType } from "./types";

const WEEKDAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const WEEKDAY_LONG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export interface ForecastDay {
  date: string;
  weekday: number;
  weekdayShort: string;
  weekdayLong: string;
  dayOfMonth: string;
  isWeekend: boolean;
}

export interface ForecastCell {
  date: string;
  available: number;
  booked: number;
  sellable: number;
  occupancy: number;
}

export interface ForecastRow {
  roomTypeId: string;
  name: string;
  code: string;
  totalRooms: number;
  sellable: number;
  cells: ForecastCell[];
}

export interface ForecastTotal {
  date: string;
  available: number;
  booked: number;
  sellable: number;
  occupancy: number;
}

export interface ForecastMatrix {
  startDate: string;
  days: ForecastDay[];
  rows: ForecastRow[];
  totals: ForecastTotal[];
}

export function forecastDay(date: string): ForecastDay {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return {
    date,
    weekday,
    weekdayShort: WEEKDAY_SHORT[weekday],
    weekdayLong: WEEKDAY_LONG[weekday],
    dayOfMonth: date.slice(8, 10),
    // Friday and Saturday are the hotel weekend.
    isWeekend: weekday === 5 || weekday === 6,
  };
}

export function buildForecastMatrix(
  rooms: Room[],
  roomTypes: RoomType[],
  blocks: ForecastBlock[],
  startDate: string,
  dayCount = 7,
): ForecastMatrix {
  const days = Array.from({ length: dayCount }, (_, index) => forecastDay(addDays(startDate, index)));

  const rows: ForecastRow[] = roomTypes.map((type) => {
    const typeRooms = rooms.filter((room) => room.room_type_id === type.id);
    const totalRooms = typeRooms.length;
    const oooRooms = typeRooms.filter((room) => room.status === "OUT_OF_ORDER").length;
    const sellable = Math.max(0, totalRooms - oooRooms);
    const typeBlocks = blocks.filter((block) => block.roomTypeId === type.id);

    const cells = days.map((day) => {
      const booked = typeBlocks.filter(
        (block) => block.checkIn <= day.date && block.checkOut > day.date,
      ).length;
      return {
        date: day.date,
        available: Math.max(0, sellable - booked),
        booked,
        sellable,
        occupancy: sellable > 0 ? Math.round((booked / sellable) * 1000) / 10 : 0,
      };
    });

    return { roomTypeId: type.id, name: type.name, code: type.code, totalRooms, sellable, cells };
  });

  const totals: ForecastTotal[] = days.map((day, index) => {
    const sellable = rows.reduce((sum, row) => sum + row.cells[index].sellable, 0);
    const booked = rows.reduce((sum, row) => sum + row.cells[index].booked, 0);
    const available = rows.reduce((sum, row) => sum + row.cells[index].available, 0);
    return {
      date: day.date,
      sellable,
      booked,
      available,
      occupancy: sellable > 0 ? Math.round((booked / sellable) * 1000) / 10 : 0,
    };
  });

  return { startDate, days, rows, totals };
}
