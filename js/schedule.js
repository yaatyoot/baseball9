/* 日程：2027年シーズン。昼夜は「平日はナイター、土日祝はデーゲーム」。 */
(function (root) {
  "use strict";
  // 2027年の祝日（振替休日を含む）
  const HOLIDAYS = ["2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-21", "2027-03-22", "2027-04-29", "2027-05-03", "2027-05-04", "2027-05-05",
    "2027-07-19", "2027-08-11", "2027-09-20", "2027-09-23", "2027-10-11", "2027-11-03", "2027-11-23"];
  const WD = ["日", "月", "火", "水", "木", "金", "土"];
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  function isDayGame(d) {
    const w = d.getDay();
    return w === 0 || w === 6 || HOLIDAYS.includes(ymd(d));
  }
  // 試作版：ソフトバンク対オリックスだけの日程（3連戦ごとに主催を交代、月曜は休み）
  function buildSchedule(teamKeys, games) {
    const list = [];
    const d = new Date(2027, 2, 26); // 3月26日（金）開幕
    let series = 0, inSeries = 0;
    while (list.length < games) {
      if (d.getDay() !== 1) {
        const home = teamKeys[series % 2], away = teamKeys[(series + 1) % 2];
        const day = isDayGame(d);
        list.push({ no: list.length + 1, date: ymd(d), label: `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`, home, away, day, start: day ? "13:00" : "18:00" });
        if (++inSeries === 3) { inSeries = 0; series++; d.setDate(d.getDate() + 1); }
      }
      d.setDate(d.getDate() + 1);
    }
    return list;
  }
  root.Schedule = { buildSchedule, isDayGame, HOLIDAYS };
})(window);
