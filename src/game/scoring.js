// Tennis scoring with three family-friendly formats.
export const FORMATS = {
  quick:   { id: 'quick',   label: 'Quick Rally',  desc: 'First to 7 points (win by 2, max 11).' },
  short:   { id: 'short',   label: 'Short Match',  desc: 'First to 3 games. No deuce: next point wins.' },
  classic: { id: 'classic', label: 'Classic Set',  desc: 'Full set to 6 games, deuce and tiebreak.' },
};

const CALL = ['Love', 'Fifteen', 'Thirty', 'Forty'];
const SHORT = ['0', '15', '30', '40'];

export class Scoring {
  constructor(format = 'quick', names = ['Team 1', 'Team 2']) {
    this.format = format; this.names = names;
    this.points = [0, 0]; this.games = [0, 0]; this.tiebreak = false; this.winner = null;
    this.pointsPlayed = 0; this.gamePoints = 0; // points within the current game (for serve sides)
    this.history = [];
  }

  // Returns { text, gameWon, matchWon, gameTo }
  point(t) {
    const o = 1 - t;
    this.points[t]++; this.pointsPlayed++; this.gamePoints++;
    const P = this.points;
    let gameWon = false, text = '';
    if (this.format === 'quick') {
      if ((P[t] >= 7 && P[t] - P[o] >= 2) || P[t] >= 11) { this.winner = t; return { text: `${this.names[t]} wins!`, gameWon: true, matchWon: true }; }
      text = `${P[0]} – ${P[1]}`;
      if (P[t] >= 6 && P[t] > P[o]) text += ' · Match point!';
      return { text, gameWon: false, matchWon: false };
    }
    if (this.tiebreak) {
      if (P[t] >= 7 && P[t] - P[o] >= 2) gameWon = true;
      else text = `Tiebreak ${P[0]} – ${P[1]}`;
    } else if (this.format === 'short') {
      if (P[t] >= 4) gameWon = true; // no-ad: 3-3 then next point wins
      else text = this.call();
    } else {
      if (P[t] >= 4 && P[t] - P[o] >= 2) gameWon = true;
      else text = this.call();
    }
    if (gameWon) {
      this.games[t]++;
      const G = this.games;
      this.points = [0, 0]; this.gamePoints = 0;
      const wasTB = this.tiebreak; this.tiebreak = false;
      let matchWon = false;
      if (this.format === 'short' && G[t] >= 3) matchWon = true;
      if (this.format === 'classic' && ((G[t] >= 6 && G[t] - G[o] >= 2) || wasTB)) matchWon = true;
      if (this.format === 'classic' && G[0] === 6 && G[1] === 6) this.tiebreak = true;
      if (matchWon) { this.winner = t; return { text: `Game, set and match ${this.names[t]}!`, gameWon: true, matchWon: true }; }
      return { text: `Game ${this.names[t]}! ${G[0]} – ${G[1]}`, gameWon: true, matchWon: false, tiebreakStart: this.tiebreak };
    }
    return { text, gameWon: false, matchWon: false };
  }

  call() {
    const [a, b] = this.points;
    if (this.format === 'short' && a === 3 && b === 3) return 'Deciding point!';
    if (a >= 3 && b >= 3) {
      if (a === b) return 'Deuce';
      return `Advantage ${this.names[a > b ? 0 : 1]}`;
    }
    if (a === b) return `${CALL[a]}-All`;
    return `${CALL[a]}-${CALL[b]}`;
  }

  // Short strings for the HUD scoreboard.
  display() {
    if (this.format === 'quick') return { line: this.points.map(String), sub: ['', ''] };
    const P = this.points;
    let line;
    if (this.tiebreak) line = P.map(String);
    else if (P[0] >= 3 && P[1] >= 3 && this.format === 'classic') line = P[0] === P[1] ? ['40', '40'] : P[0] > P[1] ? ['AD', '40'] : ['40', 'AD'];
    else line = P.map((p) => SHORT[Math.min(p, 3)]);
    return { line, sub: this.games.map(String) };
  }

  // Which side the server stands on: even points in the game = deuce (right) court.
  deuceSide() { return this.gamePoints % 2 === 0; }
}
