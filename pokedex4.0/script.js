
const API = "https://pokeapi.co/api/v2";
const TOTAL_SPECIES = 1025;
const PAGE_SIZE = 60;

let allPokemon = [];
let visiblePokemon = [];
let displayed = 0;
let generationNames = {};
let currentPokemon = null;
let requestToken = 0;

const favorites = new Set(JSON.parse(localStorage.getItem("favorites") || "[]"));
const seen = new Set(JSON.parse(localStorage.getItem("seen") || "[]"));
const caught = new Set(JSON.parse(localStorage.getItem("caught") || "[]"));
let team = JSON.parse(localStorage.getItem("team") || "[]");

const profile = JSON.parse(localStorage.getItem("trainerProfile") || "{}");

const $ = id => document.getElementById(id);

function saveSet(key, set) {
  localStorage.setItem(key, JSON.stringify([...set]));
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function normalImage(pokemon) {
  return pokemon.sprites.other?.["official-artwork"]?.front_default
    || pokemon.sprites.front_default
    || "";
}

function pokemonImage(pokemon, shiny = false) {
  if (shiny) {
    return pokemon.sprites.other?.["official-artwork"]?.front_shiny
      || pokemon.sprites.front_shiny
      || normalImage(pokemon);
  }
  return normalImage(pokemon);
}

async function start() {
  loadProfile();
  updateProgress();
  renderTeam();

  $("pokemonGrid").innerHTML = "<p class='muted'>Loading the Pokédex...</p>";

  try {
    const response = await fetch(`${API}/pokemon?limit=2000`);
    if (!response.ok) throw new Error("PokéAPI unavailable");

    const data = await response.json();
    const results = data.results;
    const batchSize = 40;

    for (let i = 0; i < results.length; i += batchSize) {
      const batch = results.slice(i, i + batchSize);

      const loaded = await Promise.all(batch.map(async item => {
        try {
          const res = await fetch(item.url);
          if (!res.ok) return null;
          return await res.json();
        } catch {
          return null;
        }
      }));

      allPokemon.push(...loaded.filter(Boolean));
      $("resultCount").textContent = `${allPokemon.length} Pokémon loaded`;
    }

    allPokemon.sort((a, b) => a.id - b.id);

    fillCompareMenus();
    renderTeam();

    await loadTypes();
    applyFilters();

  } catch (error) {
    console.error(error);
    $("pokemonGrid").innerHTML =
      "<p>Could not load Pokémon. Check your internet connection and refresh.</p>";
    $("resultCount").textContent = "Loading failed";
  }
}

async function loadTypes() {
  try {
    const response = await fetch(`${API}/type`);
    const data = await response.json();

    data.results
      .filter(type => !["unknown", "shadow"].includes(type.name))
      .forEach(type => {
        const option = document.createElement("option");
        option.value = type.name;
        option.textContent = capitalize(type.name);
        $("typeFilter").appendChild(option);
      });
  } catch {
    console.warn("Could not load types.");
  }
}

async function getGenerationNames(generation) {
  if (generationNames[generation]) return generationNames[generation];

  const response = await fetch(`${API}/generation/${generation}`);
  if (!response.ok) throw new Error("Generation could not be loaded");

  const data = await response.json();
  const names = new Set(data.pokemon_species.map(item => item.name));

  generationNames[generation] = names;
  return names;
}

async function applyFilters() {
  const token = ++requestToken;

  const search = $("searchInput").value.trim().toLowerCase();
  const type = $("typeFilter").value;
  const generation = $("generationFilter").value;
  const status = $("statusFilter").value;

  let generationSet = null;

  if (generation) {
    $("resultCount").textContent = "Loading generation...";

    try {
      generationSet = await getGenerationNames(generation);
    } catch {
      $("resultCount").textContent = "Could not load generation";
      return;
    }
  }

  if (token !== requestToken) return;

  visiblePokemon = allPokemon.filter(pokemon => {
    const matchesSearch =
      pokemon.name.includes(search) || String(pokemon.id) === search;

    const matchesType = !type ||
      pokemon.types.some(item => item.type.name === type);

    const matchesGeneration = !generationSet ||
      generationSet.has(pokemon.name);

    const matchesStatus =
      !status ||
      (status === "seen" && seen.has(pokemon.id)) ||
      (status === "caught" && caught.has(pokemon.id)) ||
      (status === "favorites" && favorites.has(pokemon.id));

    return matchesSearch && matchesType &&
      matchesGeneration && matchesStatus;
  });

  displayed = 0;
  $("pokemonGrid").innerHTML = "";
  $("resultCount").textContent = `${visiblePokemon.length} results`;

  renderNextPage(token);
}

function renderNextPage(token = requestToken) {
  if (token !== requestToken) return;

  const batch = visiblePokemon.slice(displayed, displayed + PAGE_SIZE);
  const shiny = $("shinyToggle").checked;

  batch.forEach(pokemon => {
    const card = document.createElement("article");
    card.className = "pokemon-card";

    const img = document.createElement("img");
    img.src = pokemonImage(pokemon, shiny);
    img.alt = pokemon.name;
    img.loading = "lazy";

    const number = document.createElement("div");
    number.className = "pokemon-number";
    number.textContent = `#${String(pokemon.id).padStart(4, "0")}`;

    const name = document.createElement("h3");
    name.textContent = pokemon.name.replaceAll("-", " ");

    const types = document.createElement("div");
    types.className = "types";

    pokemon.types.forEach(item => {
      const span = document.createElement("span");
      span.className = "type";
      span.textContent = item.type.name;
      types.appendChild(span);
    });

    const star = document.createElement("button");
    star.className = "favorite";
    star.textContent = favorites.has(pokemon.id) ? "★" : "☆";
    star.title = "Toggle favorite";

    star.addEventListener("click", event => {
      event.stopPropagation();
      toggleFavorite(pokemon.id);
      star.textContent = favorites.has(pokemon.id) ? "★" : "☆";

      if ($("statusFilter").value === "favorites") {
        applyFilters();
      }
    });

    card.append(img, number, name, types, star);
    card.addEventListener("click", () => openDetails(pokemon));

    $("pokemonGrid").appendChild(card);
  });

  displayed += batch.length;

  $("loadMore").style.display =
    displayed < visiblePokemon.length ? "block" : "none";
}

function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);

  saveSet("favorites", favorites);
}

function loadProfile() {
  $("trainerName").value = profile.name || "";
  $("trainerAvatar").value = profile.avatar || "🧢";
  updateProfileTitle();
}

function updateProfileTitle() {
  const name = $("trainerName").value.trim() || "Trainer";
  const avatar = $("trainerAvatar").value || "🧢";

  $("profileTitle").textContent = `${avatar} Welcome, ${name}!`;
}

function saveProfile() {
  const data = {
    name: $("trainerName").value.trim() || "Trainer",
    avatar: $("trainerAvatar").value
  };

  localStorage.setItem("trainerProfile", JSON.stringify(data));
  updateProfileTitle();
}

function updateProgress() {
  const count = [...caught].filter(id => id <= TOTAL_SPECIES).length;

  $("progressText").textContent =
    `Caught: ${count} / ${TOTAL_SPECIES}`;

  $("progressBar").style.width =
    `${Math.min(100, count / TOTAL_SPECIES * 100)}%`;
}

function markSeen(id) {
  seen.add(id);
  saveSet("seen", seen);
  applyStatusIfNeeded();
  updateProgress();
}

function markCaught(id) {
  caught.add(id);
  seen.add(id);

  saveSet("caught", caught);
  saveSet("seen", seen);

  applyStatusIfNeeded();
  updateProgress();
}

function applyStatusIfNeeded() {
  const status = $("statusFilter").value;

  if (status === "seen" || status === "caught") {
    applyFilters();
  }
}

function addToTeam(pokemon) {
  if (team.includes(pokemon.id)) {
    alert("This Pokémon is already in your team.");
    return;
  }

  if (team.length >= 6) {
    alert("Your team can only have 6 Pokémon.");
    return;
  }

  team.push(pokemon.id);
  localStorage.setItem("team", JSON.stringify(team));
  renderTeam();
}

function removeFromTeam(id) {
  team = team.filter(item => item !== id);

  localStorage.setItem("team", JSON.stringify(team));
  renderTeam();
}

function renderTeam() {
  $("teamCount").textContent = `${team.length}/6`;
  $("teamList").innerHTML = "";

  if (!team.length) {
    $("teamList").innerHTML =
      "<p class='muted'>Your team is empty. Add Pokémon from their details.</p>";
    return;
  }

  team.forEach(id => {
    const pokemon = allPokemon.find(item => item.id === id);
    if (!pokemon) return;

    const member = document.createElement("div");
    member.className = "team-member";

    const img = document.createElement("img");
    img.src = normalImage(pokemon);
    img.alt = pokemon.name;

    const name = document.createElement("strong");
    name.textContent = capitalize(pokemon.name);

    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.addEventListener("click", () => removeFromTeam(id));

    member.append(img, name, remove);
    $("teamList").appendChild(member);
  });
}

async function openDetails(pokemon) {
  currentPokemon = pokemon;
  markSeen(pokemon.id);

  $("pokemonModal").classList.remove("hidden");
  $("modalBody").innerHTML = "<p>Loading Pokémon details...</p>";

  const image = pokemonImage(pokemon, $("shinyToggle").checked);
  const types = pokemon.types.map(item => item.type.name).join(" / ");

  $("modalBody").innerHTML = `
    <div class="detail-header">
      <img src="${image}" alt="${pokemon.name}">
      <p class="pokemon-number">#${String(pokemon.id).padStart(4, "0")}</p>
      <h2>${pokemon.name.replaceAll("-", " ")}</h2>
      <p>${types}</p>

      <div class="detail-actions">
        <button id="seenButton" class="secondary">Mark Seen ✓</button>
        <button id="caughtButton">Mark Caught ★</button>
        <button id="teamButton" class="secondary">Add to Team +</button>
        <button id="evolutionButton" class="secondary">Evolution Tree</button>
        <button id="cryButton" class="secondary">Play Cry 🔊</button>
      </div>
    </div>

    <div class="detail-stats">
      <h3>Base Stats</h3>

      ${pokemon.stats.map(stat => `
        <div class="stat-row">
          <div class="stat-label">
            <span>${stat.stat.name.toUpperCase()}</span>
            <strong>${stat.base_stat}</strong>
          </div>

          <div class="stat-track">
            <div class="stat-fill"
              style="width:${Math.min(100, stat.base_stat / 180 * 100)}%">
            </div>
          </div>
        </div>
      `).join("")}
    </div>

    <div id="evolutionArea"></div>
  `;

  $("seenButton").addEventListener("click", () => markSeen(pokemon.id));
  $("caughtButton").addEventListener("click", () => markCaught(pokemon.id));
  $("teamButton").addEventListener("click", () => addToTeam(pokemon));
  $("evolutionButton").addEventListener("click", () => loadEvolution(pokemon));

  $("cryButton").addEventListener("click", () => {
    const cry = pokemon.cries?.latest;

    if (cry) {
      const audio = new Audio(cry);
      audio.play().catch(() =>
        alert("Could not play this Pokémon cry.")
      );
    } else {
      alert("No cry available for this Pokémon.");
    }
  });
}

async function loadEvolution(pokemon) {
  const area = $("evolutionArea");
  area.innerHTML = "<p class='muted'>Loading evolution chain...</p>";

  try {
    const speciesResponse = await fetch(pokemon.species.url);
    const species = await speciesResponse.json();

    if (!species.evolution_chain?.url) {
      area.innerHTML = "<p>No evolution information available.</p>";
      return;
    }

    const chainResponse = await fetch(species.evolution_chain.url);
    const chainData = await chainResponse.json();

    const names = [];

    function walk(node) {
      names.push(node.species.name);
      node.evolves_to.forEach(walk);
    }

    walk(chainData.chain);

    const entries = await Promise.all(names.map(async name => {
      try {
        const response = await fetch(`${API}/pokemon/${name}`);

        if (!response.ok) return { name, image: "" };

        const data = await response.json();

        return {
          name,
          image: normalImage(data),
          id: data.id
        };
      } catch {
        return { name, image: "" };
      }
    }));

    area.innerHTML = "<h3>Evolution Chain</h3>";

    const list = document.createElement("div");
    list.className = "evolution-list";

    entries.forEach((entry, index) => {
      const item = document.createElement("div");
      item.className = "evolution-item";

      if (entry.image) {
        const img = document.createElement("img");
        img.src = entry.image;
        img.alt = entry.name;
        item.appendChild(img);
      }

      const label = document.createElement("span");
      label.textContent = entry.name.replaceAll("-", " ");
      item.appendChild(label);

      if (index < entries.length - 1) {
        const arrow = document.createElement("span");
        arrow.textContent = "→";
        list.append(item, arrow);
      } else {
        list.appendChild(item);
      }

      item.addEventListener("click", () => {
        const found = allPokemon.find(p => p.name === entry.name);
        if (found) openDetails(found);
      });
    });

    area.appendChild(list);

  } catch {
    area.innerHTML =
      "<p>Could not load evolution information.</p>";
  }
}

function fillCompareMenus() {
  const options = allPokemon
    .map(pokemon =>
      `<option value="${pokemon.id}">#${pokemon.id} ${pokemon.name}</option>`
    ).join("");

  $("compareA").innerHTML =
    '<option value="">Choose Pokémon 1</option>' + options;

  $("compareB").innerHTML =
    '<option value="">Choose Pokémon 2</option>' + options;
}

function comparePokemon() {
  const a = allPokemon.find(
    p => p.id === Number($("compareA").value)
  );

  const b = allPokemon.find(
    p => p.id === Number($("compareB").value)
  );

  if (!a || !b) {
    $("comparisonResult").innerHTML =
      "<p class='muted'>Choose two Pokémon first.</p>";
    return;
  }

  const statNames = ["hp", "attack", "defense", "speed"];

  function makeCard(pokemon) {
    return `
      <div class="compare-card">
        <img src="${normalImage(pokemon)}" alt="${pokemon.name}">
        <h3>${capitalize(pokemon.name)}</h3>

        ${statNames.map(name => {
          const stat = pokemon.stats.find(
            s => s.stat.name === name
          );

          const value = stat ? stat.base_stat : 0;

          return `
            <div class="stat-row">
              <div class="stat-label">
                <span>${capitalize(name)}</span>
                <strong>${value}</strong>
              </div>

              <div class="stat-track">
                <div class="stat-fill"
                  style="width:${Math.min(100, value / 180 * 100)}%">
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  $("comparisonResult").innerHTML =
    `<div class="compare-grid">${makeCard(a)}${makeCard(b)}</div>`;
}

$("saveProfile").addEventListener("click", saveProfile);
$("trainerName").addEventListener("input", updateProfileTitle);
$("trainerAvatar").addEventListener("change", updateProfileTitle);

$("searchInput").addEventListener("input", applyFilters);
$("typeFilter").addEventListener("change", applyFilters);
$("generationFilter").addEventListener("change", applyFilters);
$("statusFilter").addEventListener("change", applyFilters);
$("shinyToggle").addEventListener("change", applyFilters);

$("loadMore").addEventListener("click", () => renderNextPage());
$("compareButton").addEventListener("click", comparePokemon);

$("closeModal").addEventListener("click", () => {
  $("pokemonModal").classList.add("hidden");
});

$("pokemonModal").addEventListener("click", event => {
  if (event.target === $("pokemonModal")) {
    $("pokemonModal").classList.add("hidden");
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    $("pokemonModal").classList.add("hidden");
  }
});

start();
