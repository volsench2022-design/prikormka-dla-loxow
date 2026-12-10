const products = [
  { id: "apple", name: "Apple", icon: "🍎", color: "#f8b4a1", light: "#ffe4da", shadow: "#d98670" },
  { id: "orange", name: "Orange", icon: "🍊", color: "#f6ca7d", light: "#ffedc7", shadow: "#d89c49" },
  { id: "pear", name: "Pear", icon: "🍐", color: "#d4df94", light: "#f0f3cb", shadow: "#a6b668" },
  { id: "grapes", name: "Grapes", icon: "🍇", color: "#c5b4df", light: "#e8dff5", shadow: "#9b82bc" },
  { id: "berry", name: "Berry", icon: "🍓", color: "#f5a8b0", light: "#ffdde0", shadow: "#d97c88" },
  { id: "lemon", name: "Lemon", icon: "🍋", color: "#f5df7c", light: "#fff5c3", shadow: "#d0b750" },
  { id: "melon", name: "Melon", icon: "🍉", color: "#f2a0a1", light: "#ffdcce", shadow: "#ca7379" },
  { id: "avocado", name: "Avocado", icon: "🥑", color: "#b8d2a0", light: "#e1edcf", shadow: "#8da77a" }
];

const columns = 8;
const rows = 8;
const streakDuration = 5000;
const board = document.querySelector("#board");
const shelfScene = document.querySelector(".shelf-scene");
const effects = document.querySelector("#effects");
const gameMessage = document.querySelector("#game-message");
let tiles = [];
let selectedIndex = null;
let score = 0;
let bestScore = 0;
let streakMultiplier = 1;
let streakEndsAt = 0;
let locked = false;
let dragStart = null;
let suppressClickUntil = 0;
let hintTimeout;

function randomProduct() {
  return products[Math.floor(Math.random() * products.length)].id;
}

function randomTile() {
  return { product: randomProduct(), special: null, targetProduct: null };
}

function createMatchFreeBoard() {
  const generated = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      const choices = products.filter((product) => {
        const makesHorizontalMatch = column >= 2
          && generated[index - 1].product === product.id
          && generated[index - 2].product === product.id;
        const makesVerticalMatch = row >= 2
          && generated[index - columns].product === product.id
          && generated[index - columns * 2].product === product.id;
        return !makesHorizontalMatch && !makesVerticalMatch;
      });
      generated.push({ product: choices[Math.floor(Math.random() * choices.length)].id, special: null, targetProduct: null });
    }
  }
  return generated;
}

function createPlayableBoard() {
  let generated;
  for (let attempt = 0; attempt < 100; attempt++) {
    generated = createMatchFreeBoard();
    if (hasAvailableMove(generated)) return generated;
  }
  return generated;
}

function findMatchGroups(grid = tiles) {
  const groups = [];
  for (let row = 0; row < rows; row++) {
    let start = 0;
    while (start < columns) {
      const index = row * columns + start;
      let end = start + 1;
      while (end < columns && grid[row * columns + end]?.product === grid[index]?.product) end++;
      if (grid[index] && end - start >= 3) {
        groups.push({
          direction: "row",
          indices: Array.from({ length: end - start }, (_, offset) => row * columns + start + offset)
        });
      }
      start = end;
    }
  }

  for (let column = 0; column < columns; column++) {
    let start = 0;
    while (start < rows) {
      const index = start * columns + column;
      let end = start + 1;
      while (end < rows && grid[end * columns + column]?.product === grid[index]?.product) end++;
      if (grid[index] && end - start >= 3) {
        groups.push({
          direction: "column",
          indices: Array.from({ length: end - start }, (_, offset) => (start + offset) * columns + column)
        });
      }
      start = end;
    }
  }
  return groups;
}

function findMatches(grid = tiles) {
  return new Set(findMatchGroups(grid).flatMap((group) => group.indices));
}

function hasAvailableMove(grid = tiles) {
  for (let index = 0; index < grid.length; index++) {
    const neighbors = [];
    if (index % columns < columns - 1) neighbors.push(index + 1);
    if (index + columns < grid.length) neighbors.push(index + columns);
    for (const neighbor of neighbors) {
      const triggersSpecial = grid[index].special || grid[neighbor].special;
      [grid[index], grid[neighbor]] = [grid[neighbor], grid[index]];
      const makesMatch = findMatchGroups(grid).length > 0 || triggersSpecial;
      [grid[index], grid[neighbor]] = [grid[neighbor], grid[index]];
      if (makesMatch) return true;
    }
  }
  return false;
}

function getSpecialLabel(special) {
  return {
    row: "Line Blaster",
    column: "Column Blaster",
    bomb: "Fruit Bomb",
    rainbow: "Rainbow Fruit"
  }[special];
}

function getSpecialIcon(special) {
  return { row: "↔", column: "↕", bomb: "💥", rainbow: "🌈" }[special];
}

function render() {
  board.replaceChildren(...tiles.map((tileData, index) => {
    const product = products.find((item) => item.id === tileData.product);
    const row = Math.floor(index / columns) + 1;
    const column = (index % columns) + 1;
    const specialClass = tileData.special ? ` special-tile special-${tileData.special}` : "";
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = `tile${selectedIndex === index ? " selected" : ""}${specialClass}`;
    tile.dataset.index = String(index);
    tile.style.setProperty("--tile-color", product.color);
    tile.style.setProperty("--tile-light", product.light);
    tile.style.setProperty("--tile-shadow", product.shadow);
    tile.setAttribute("aria-label", `${product.name}${tileData.special ? ` ${getSpecialLabel(tileData.special)}` : ""}, row ${row}, column ${column}`);
    tile.innerHTML = `<span class="tile-icon" aria-hidden="true">${product.icon}</span><span class="tile-name">${product.name}</span>${tileData.special ? `<span class="special-badge" aria-hidden="true">${getSpecialIcon(tileData.special)}</span>` : ""}`;
    return tile;
  }));
  updateScore();
  updateStreak();
}

function updateScore() {
  document.querySelector("#score-count").textContent = String(score);
  document.querySelector("#best-count").textContent = String(bestScore);
}

function updateStreak() {
  document.querySelector("#multiplier-count").textContent = `×${streakMultiplier}`;
  const remaining = Math.max(0, streakEndsAt - Date.now());
  const seconds = remaining / 1000;
  const timer = document.querySelector("#streak-timer");
  const fill = document.querySelector("#streak-fill");
  const track = document.querySelector(".progress-track");
  track.classList.toggle("streak-hot", streakMultiplier > 1);
  timer.textContent = remaining ? `${seconds.toFixed(1)}s` : "READY";
  fill.style.width = `${(remaining / streakDuration) * 100}%`;
  track.setAttribute("aria-valuenow", seconds.toFixed(1));
  if (streakEndsAt && remaining === 0) {
    streakEndsAt = 0;
    streakMultiplier = 1;
    timer.textContent = "BROKE!";
    document.querySelector("#multiplier-count").textContent = "×1";
    gameMessage.textContent = "Streak broke! Match again to build your multiplier.";
  }
}

function registerStreak() {
  if (streakEndsAt && Date.now() < streakEndsAt) {
    streakMultiplier++;
  } else {
    streakMultiplier = 1;
  }
  streakEndsAt = Date.now() + streakDuration;
  updateStreak();
  return streakMultiplier;
}

function areNeighbors(first, second) {
  const sameRow = Math.floor(first / columns) === Math.floor(second / columns);
  const sameColumn = first % columns === second % columns;
  return (sameRow && Math.abs(first - second) === 1)
    || (sameColumn && Math.abs(first - second) === columns);
}

function swapTiles(first, second) {
  [tiles[first], tiles[second]] = [tiles[second], tiles[first]];
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function chooseSpecial(groups, swappedIndices) {
  const rowGroups = groups.filter((group) => group.direction === "row");
  const columnGroups = groups.filter((group) => group.direction === "column");
  const intersections = [];
  for (const rowGroup of rowGroups) {
    for (const index of rowGroup.indices) {
      if (columnGroups.some((group) => group.indices.includes(index))) intersections.push(index);
    }
  }

  let group;
  let special;
  let candidates;
  if (intersections.length) {
    special = "bomb";
    candidates = intersections.filter((index) => !tiles[index].special);
    group = groups.find((candidate) => candidate.indices.includes(candidates[0]));
  } else {
    group = groups
      .filter((candidate) => candidate.indices.length >= 4)
      .sort((first, second) => second.indices.length - first.indices.length)[0];
    if (!group) return null;
    special = group.indices.length >= 5
      ? "rainbow"
      : group.direction === "row" ? "row" : "column";
    candidates = group.indices.filter((index) => !tiles[index].special);
  }

  if (!candidates || candidates.length === 0) return null;
  const swappedCandidate = swappedIndices.find((index) => candidates.includes(index));
  const anchor = swappedCandidate ?? candidates[Math.floor(candidates.length / 2)];
  let targetProduct = null;
  if (special === "rainbow") {
    const clearedIndices = new Set(group.indices);
    const counts = new Map();
    tiles.forEach((tile, index) => {
      if (!clearedIndices.has(index)) counts.set(tile.product, (counts.get(tile.product) || 0) + 1);
    });
    targetProduct = [...counts].sort((first, second) => second[1] - first[1])[0]?.[0] ?? randomProduct();
  }
  tiles[anchor].special = special;
  tiles[anchor].targetProduct = targetProduct;
  return { index: anchor, type: special };
}

function activateSpecials(matches) {
  const activated = new Set();
  const queue = [...matches].filter((index) => tiles[index]?.special);
  while (queue.length) {
    const index = queue.pop();
    if (activated.has(index)) continue;
    activated.add(index);
    const special = tiles[index].special;
    const row = Math.floor(index / columns);
    const column = index % columns;
    const add = (target) => {
      if (!matches.has(target)) matches.add(target);
      if (tiles[target]?.special && !activated.has(target)) queue.push(target);
    };

    if (special === "row") {
      for (let col = 0; col < columns; col++) add(row * columns + col);
    } else if (special === "column") {
      for (let currentRow = 0; currentRow < rows; currentRow++) add(currentRow * columns + column);
    } else if (special === "bomb") {
      for (let currentRow = Math.max(0, row - 1); currentRow <= Math.min(rows - 1, row + 1); currentRow++) {
        for (let col = Math.max(0, column - 1); col <= Math.min(columns - 1, column + 1); col++) {
          add(currentRow * columns + col);
        }
      }
    } else if (special === "rainbow") {
      const targetProduct = tiles[index].targetProduct
        ?? tiles.find((tile, tileIndex) => tileIndex !== index)?.product;
      for (let target = 0; target < tiles.length; target++) {
        if (tiles[target].product === targetProduct) add(target);
      }
    }
  }
}

function findClusters(matches) {
  const remaining = new Set(matches);
  const clusters = [];
  while (remaining.size) {
    const first = remaining.values().next().value;
    const cluster = [];
    const queue = [first];
    remaining.delete(first);
    while (queue.length) {
      const index = queue.pop();
      cluster.push(index);
      const neighbors = [
        index % columns > 0 ? index - 1 : -1,
        index % columns < columns - 1 ? index + 1 : -1,
        index - columns,
        index + columns
      ];
      for (const neighbor of neighbors) {
        if (neighbor >= 0 && neighbor < tiles.length && remaining.has(neighbor)) {
          remaining.delete(neighbor);
          queue.push(neighbor);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function spawnExplosions(matches) {
  shelfScene.classList.remove("color-wave");
  void shelfScene.offsetWidth;
  shelfScene.classList.add("color-wave");
  window.setTimeout(() => shelfScene.classList.remove("color-wave"), 900);

  const sceneBounds = shelfScene.getBoundingClientRect();
  const sparkColors = ["#fff57c", "#ff8ac6", "#7feaff", "#b9ff79", "#ff9f4d", "#ffffff"];
  for (const cluster of findClusters(matches)) {
    const bounds = cluster.map((index) => board.querySelector(`[data-index="${index}"]`)?.getBoundingClientRect()).filter(Boolean);
    if (!bounds.length) continue;
    const centerX = bounds.reduce((sum, rect) => sum + rect.left + rect.width / 2, 0) / bounds.length - sceneBounds.left;
    const centerY = bounds.reduce((sum, rect) => sum + rect.top + rect.height / 2, 0) / bounds.length - sceneBounds.top;
    const blast = document.createElement("span");
    blast.className = "explosion";
    blast.style.left = `${centerX}px`;
    blast.style.top = `${centerY}px`;
    blast.style.setProperty("--blast-color", products.find((product) => product.id === tiles[cluster[0]].product).color);
    blast.innerHTML = '<span class="blast-ring"></span><span class="blast-core"></span>';
    const particleCount = Math.min(34, 20 + cluster.length * 2);
    for (let particleIndex = 0; particleIndex < particleCount; particleIndex++) {
      const angle = (Math.PI * 2 * particleIndex) / particleCount + Math.random() * 0.18;
      const distance = 55 + Math.random() * (45 + cluster.length * 4);
      const particle = document.createElement("span");
      particle.className = "blast-particle";
      particle.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
      particle.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
      particle.style.setProperty("--spark-color", sparkColors[Math.floor(Math.random() * sparkColors.length)]);
      particle.style.setProperty("--flight-time", `${560 + Math.random() * 260}ms`);
      blast.append(particle);
    }
    effects.append(blast);
    window.setTimeout(() => blast.remove(), 950);
  }
}

function settleMatches(matches) {
  for (let column = 0; column < columns; column++) {
    const survivors = [];
    for (let row = rows - 1; row >= 0; row--) {
      const index = row * columns + column;
      if (!matches.has(index)) survivors.push(tiles[index]);
    }
    for (let row = rows - 1; row >= 0; row--) {
      const index = row * columns + column;
      tiles[index] = survivors.length ? survivors.shift() : randomTile();
    }
  }
}

async function clearMatches(groups, forcedSpecialIndices, multiplier) {
  locked = true;
  let chain = 1;
  let cleared = 0;
  let specialCreated = null;
  while (groups.length || forcedSpecialIndices.length) {
    const matches = new Set(groups.flatMap((group) => group.indices));
    if (chain === 1) forcedSpecialIndices.forEach((index) => matches.add(index));
    if (chain === 1) {
      specialCreated = chooseSpecial(groups, forcedSpecialIndices);
      if (specialCreated) matches.delete(specialCreated.index);
    }
    activateSpecials(matches);
    if (matches.size === 0) break;

    cleared += matches.size;
    score += matches.size * 20 * multiplier * chain;
    bestScore = Math.max(bestScore, score);
    updateScore();
    const blastMessage = specialCreated
      ? ` ${getSpecialLabel(specialCreated.type)} created!`
      : "";
    gameMessage.textContent = chain > 1
      ? `Chain reaction ×${chain}! ${matches.size} blasted!`
      : `${matches.size} blasted ×${multiplier}!${blastMessage}`;
    spawnExplosions(matches);
    for (const index of matches) {
      board.querySelector(`[data-index="${index}"]`)?.classList.add("pop");
    }
    await wait(340);
    settleMatches(matches);
    selectedIndex = null;
    render();
    await wait(120);
    groups = findMatchGroups();
    forcedSpecialIndices = [];
    specialCreated = null;
    chain++;
  }

  if (!hasAvailableMove()) {
    tiles = createPlayableBoard();
    render();
    gameMessage.textContent = "Fresh shelf! Keep that streak alive!";
  } else if (cleared) {
    gameMessage.textContent = chain > 2
      ? `Wild chain reaction! ${cleared} fruits blasted at ×${multiplier}!`
      : `Nice blast! ${cleared} fruits popped at ×${multiplier}!`;
  }
  locked = false;
}

async function attemptSwap(first, second) {
  if (locked || !areNeighbors(first, second)) return;
  selectedIndex = null;
  swapTiles(first, second);
  const groups = findMatchGroups();
  const forcedSpecialIndices = [first, second].filter((index) => tiles[index].special);
  if (!groups.length && !forcedSpecialIndices.length) {
    swapTiles(first, second);
    render();
    const firstTile = board.querySelector(`[data-index="${first}"]`);
    const secondTile = board.querySelector(`[data-index="${second}"]`);
    firstTile?.classList.add("no-match");
    secondTile?.classList.add("no-match");
    gameMessage.textContent = "No match that time — try a different swap.";
    window.setTimeout(() => {
      firstTile?.classList.remove("no-match");
      secondTile?.classList.remove("no-match");
    }, 350);
    return;
  }
  const multiplier = registerStreak();
  render();
  await clearMatches(groups, forcedSpecialIndices, multiplier);
}

function startGame() {
  window.clearTimeout(hintTimeout);
  tiles = createPlayableBoard();
  selectedIndex = null;
  score = 0;
  streakMultiplier = 1;
  streakEndsAt = 0;
  locked = false;
  effects.replaceChildren();
  shelfScene.classList.remove("color-wave");
  gameMessage.textContent = "Four makes a Line Blaster, five a Rainbow Fruit, and an L or T makes a Fruit Bomb!";
  render();
}

function findHint() {
  for (let index = 0; index < tiles.length; index++) {
    const neighbors = [];
    if (index % columns < columns - 1) neighbors.push(index + 1);
    if (index + columns < tiles.length) neighbors.push(index + columns);
    for (const neighbor of neighbors) {
      const triggersSpecial = tiles[index].special || tiles[neighbor].special;
      swapTiles(index, neighbor);
      const makesMatch = findMatchGroups().length > 0 || triggersSpecial;
      swapTiles(index, neighbor);
      if (makesMatch) return [index, neighbor];
    }
  }
  return null;
}

function showHint() {
  if (locked) return;
  window.clearTimeout(hintTimeout);
  const hint = findHint();
  if (!hint) {
    gameMessage.textContent = "The shelf got a fresh shuffle!";
    tiles = createPlayableBoard();
    selectedIndex = null;
    render();
    return;
  }
  const [first, second] = hint;
  board.querySelector(`[data-index="${first}"]`)?.classList.add("hint");
  board.querySelector(`[data-index="${second}"]`)?.classList.add("hint");
  gameMessage.textContent = "Swap the two glowing fruits to make a match!";
  hintTimeout = window.setTimeout(() => {
    board.querySelectorAll(".tile.hint").forEach((tile) => tile.classList.remove("hint"));
  }, 1100);
}

board.addEventListener("click", (event) => {
  if (Date.now() < suppressClickUntil || locked) return;
  const tile = event.target.closest(".tile");
  if (!tile) return;
  const index = Number(tile.dataset.index);
  if (selectedIndex === null || selectedIndex === index || !areNeighbors(selectedIndex, index)) {
    selectedIndex = selectedIndex === index ? null : index;
    render();
    return;
  }
  attemptSwap(selectedIndex, index);
});

board.addEventListener("keydown", (event) => {
  const tile = event.target.closest(".tile");
  if (!tile || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
  const index = Number(tile.dataset.index);
  const offsets = { ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 };
  const neighbor = index + offsets[event.key];
  if (neighbor < 0 || neighbor >= tiles.length || !areNeighbors(index, neighbor)) return;
  event.preventDefault();
  attemptSwap(index, neighbor);
});

board.addEventListener("pointerdown", (event) => {
  const tile = event.target.closest(".tile");
  if (tile) dragStart = Number(tile.dataset.index);
});

document.addEventListener("pointerup", (event) => {
  if (dragStart === null) return;
  const start = dragStart;
  dragStart = null;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".tile");
  if (!target) return;
  const end = Number(target.dataset.index);
  if (start !== end && areNeighbors(start, end)) {
    suppressClickUntil = Date.now() + 400;
    attemptSwap(start, end);
  }
});

document.addEventListener("pointercancel", () => {
  dragStart = null;
});

document.querySelector("#hint-button").addEventListener("click", showHint);
document.querySelector("#restart-button").addEventListener("click", startGame);
window.setInterval(updateStreak, 100);
startGame();
