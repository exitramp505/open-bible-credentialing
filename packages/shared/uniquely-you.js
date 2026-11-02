export function discRank(value) {
  return String(value || "").trim().toUpperCase().replace(/[^DISC]/g, "");
}
export function validDiscRank(value) {
  const letters = discRank(value);
  return letters.length === 4 && new Set(letters).size === 4 && ["D","I","S","C"].every(letter => letters.includes(letter));
}
export function validateUniquelyYou(answers) {
  return {
    discExpected: !validDiscRank(answers.discExpected),
    discSelf: !validDiscRank(answers.discSelf),
    primaryGifts: answers.primaryGifts.trim().length < 4,
    learned: answers.learned.trim().length < 10
  };
}
