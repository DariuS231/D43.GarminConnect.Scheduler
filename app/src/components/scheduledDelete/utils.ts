export const getMonthName = (monthNumber: number) => {
  // Day 1 avoids rolling over into the next month (e.g. Jan 31 -> "Feb 31" -> March).
  const date = new Date(2000, monthNumber, 1);

  return date.toLocaleString(undefined, { month: "long" });
};
