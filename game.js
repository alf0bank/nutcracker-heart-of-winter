'use strict';

const LEVELS = [
    {
        name: 'Рождественский дворец',
        goal: 'Открой снежные ворота',
        hint: 'Подойди к снежному шару слева. Толкни его на плиту со снежинкой. Когда ворота засияют, подойди к ним.',
        start: [2, 4],
        door: [10, 2],
        balls: [[4, 4]],
        plates: [[8, 4]],
        enemies: [],
        walls: [[3, 2], [3, 3], [6, 2], [6, 3], [6, 5], [6, 6], [8, 6], [9, 6]],
        decor: [[1, 1, 'tree'], [10, 7, 'gift'], [4, 1, 'gift']],
        ice: [[7, 4], [8, 4], [9, 4]]
    },
    {
        name: 'Ледяное подземелье',
        goal: 'Разбуди две снежные плиты',
        hint: 'На этот раз обе плиты должны быть заняты одновременно. Толкни снежный шар в мышиного стража, если он мешает пройти. Не загоняй шары в углы.',
        start: [2, 4],
        door: [10, 1],
        balls: [[4, 2], [4, 6]],
        plates: [[8, 3], [8, 6]],
        enemies: [[7, 6, 'mouse']],
        walls: [[3, 3], [3, 5], [6, 1], [6, 4], [6, 5], [6, 7], [9, 4], [10, 4], [9, 5]],
        decor: [[1, 1, 'gift'], [10, 7, 'tree']],
        ice: [[7, 2], [8, 2], [7, 3], [8, 3], [7, 6], [8, 6], [9, 6]]
    },
    {
        name: 'Тронный зал Мышиного короля',
        goal: 'Верни Сердце зимы',
        hint: 'Толкни снежный шар в Мышиного короля. Активируй обе снежные плиты и пройди через сияющие ворота. Осторожно, стражи отнимают жизни.',
        start: [2, 4],
        door: [10, 1],
        balls: [[4, 4], [4, 2], [4, 6]],
        plates: [[8, 2], [8, 6]],
        enemies: [[8, 4, 'king'], [7, 2, 'mouse'], [9, 6, 'mouse']],
        walls: [[3, 3], [3, 5], [6, 3], [6, 5], [6, 7], [9, 3], [9, 5], [10, 5]],
        decor: [[1, 1, 'tree'], [10, 7, 'gift']],
        ice: [[7, 2], [8, 2], [7, 4], [8, 4], [9, 4], [7, 6], [8, 6], [9, 6]]
    }
];

const $ = id => document.getElementById(id),
    canvas = $('game'),
    ctx = canvas.getContext('2d'),
    SIZE = 64,
    COLS = 12,
    ROWS = 9;

const images = {};

const assetNames = [
    'hero',
    'snow',
    'door',
    'floor',
    'ice',
    'wall',
    'tree',
    'gift',
    'mouse',
    'king'
];

let levelIndex = 0,
    state,
    history = [],
    stage = 'menu',
    totalScore = 0,
    completed = [],
    started = 0,
    levelStarted = 0,
    soundOn = true,
    audio,
    musicTimer = null,
    lastDir = 1,
    flash = 0,
    animation = null;

const point = ([x, y]) => ({ x, y });

const key = p => `${p.x},${p.y}`;

const same = (a, b) =>
    a.x === b.x && a.y === b.y;

const copy = o =>
    JSON.parse(JSON.stringify(o));

const step = (p, dx, dy) => ({
    x: p.x + dx,
    y: p.y + dy
});

const current = () => LEVELS[levelIndex];

const isWall = p =>
    p.x <= 0 ||
    p.x >= COLS - 1 ||
    p.y <= 0 ||
    p.y >= ROWS - 1 ||
    current().walls.some(w => same(point(w), p));

const isDoor = p =>
    same(point(current().door), p);

const ballAt = p =>
    state.balls.findIndex(b => same(b, p));

const enemyAt = p =>
    state.enemies.findIndex(e => same(e, p));

const plateCount = () =>
    current().plates.filter(p =>
        state.balls.some(b => same(b, point(p)))
    ).length;

const open = () =>
    plateCount() === current().plates.length &&
    !state.enemies.some(e => e.type === 'king');

const score = () =>
    Math.max(
        0,
        totalScore + state.points + plateCount() * 50
    );

function show(name) {
    stage = name;

    document.querySelectorAll('.screen').forEach(s =>
        s.classList.toggle('active', s.id === name)
    );

    if (name === 'gameScreen')
        render();
}

function message(text) {
    $('status').textContent = text;
}

function newLevel(index) {
    levelIndex = index;

    const l = current();

    state = {
        hero: point(l.start),
        balls: l.balls.map(point),
        enemies: l.enemies.map(([x, y, type]) => ({
            x,
            y,
            type
        })),
        lives: 3,
        points: 0,
        moves: 0
    };

    history = [];
    lastDir = 1;
    animation = null;
    levelStarted = Date.now();

    $('chapterNo').textContent =
        `Глава ${index + 1} из ${LEVELS.length}`;

    $('chapterTitle').textContent = l.name;
    $('goal').textContent = l.goal;
    $('hint').textContent = l.hint;

    message('Найди снег и начни решать загадку.');

    show('gameScreen');
    updateHUD();
}

function startGame() {
    totalScore = 0;
    completed = [];
    started = Date.now();

    newLevel(0);
    startMusic();
}

function updateHUD() {
    if (!state)
        return;

    $('lives').textContent =
        '♥'.repeat(state.lives) +
        '♡'.repeat(3 - state.lives);

    $('score').textContent = score();

    $('plates').textContent =
        `Плиты ${plateCount()}/${current().plates.length}`;

    $('enemies').textContent =
        `Враги ${state.enemies.length}`;

    $('undo').disabled = history.length === 0;

    render();
}

function timeText(ms) {
    const s = Math.floor(ms / 1000);

    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

setInterval(() => {
    if (stage === 'gameScreen')
        $('time').textContent =
            timeText(Date.now() - started);
}, 250);

function move(dx, dy) {
    if (
        stage !== 'gameScreen' ||
        $('help').open ||
        !state
    )
        return;

    const n = step(state.hero, dx, dy);

    if (dx)
        lastDir = dx;

    if (isWall(n)) {
        message('Здесь стена.');
        return;
    }

    if (isDoor(n) && !open()) {
        message('Ворота закрыты. Активируй снежные плиты.');
        tone(180, .1);
        return;
    }

    const b = ballAt(n),
        e = enemyAt(n);

    if (b >= 0) {
        const dest = step(n, dx, dy);

        if (
            isWall(dest) ||
            isDoor(dest) ||
            ballAt(dest) >= 0
        ) {
            message('Шар не сдвинуть. Попробуй с другой стороны.');
            return;
        }

        history.push(copy(state));

        const hit = enemyAt(dest);

        if (hit >= 0) {
            const defeated =
                state.enemies.splice(hit, 1)[0];

            state.points +=
                defeated.type === 'king' ? 300 : 25;

            message(
                defeated.type === 'king'
                    ? 'Мышиный король побеждён!'
                    : 'Снежный шар прогнал стража!'
            );

            tone(520, .19);
        }
        else {
            message('Снежный шар перемещён.');
            tone(300, .08);
        }

        state.balls[b] = dest;

        animation = {
            type: 'ball',
            index: b,
            from: n,
            to: dest,
            at: performance.now()
        };

        state.hero = n;
        state.moves++;
    }
    else if (e >= 0) {
        history.push(copy(state));

        state.lives--;

        state.points =
            Math.max(0, state.points - 10);

        state.moves++;

        flash = performance.now() + 240;

        tone(125, .25);

        if (state.lives === 0) {
            updateHUD();
            finish(false);
            return;
        }

        message('Страж атаковал! Потеряна жизнь. Используй снег, чтобы прогнать его.');
    }
    else {
        history.push(copy(state));

        state.hero = n;
        state.moves++;

        message('Найди путь к снежным плитам.');
    }

    if (open()) {
        message('Ворота открыты! Подойди к ним.');

        if (isDoor(state.hero)) {
            finish(true);
            return;
        }
    }

    updateHUD();
}

function undo() {
    if (
        stage !== 'gameScreen' ||
        !history.length
    )
        return;

    state = history.pop();

    animation = null;

    message('Последний ход отменён.');

    updateHUD();

    tone(390, .08);
}

function finish(win) {
    const l = current();

    let points = score();

    if (win) {
        const gain =
            state.points + plateCount() * 50 + 100;

        totalScore += gain;

        points = totalScore;

        completed.push({
            name: l.name,
            moves: state.moves,
            seconds: Math.round(
                (Date.now() - levelStarted) / 1000
            ),
            points: gain
        });
    }

    const final =
        win && levelIndex === LEVELS.length - 1;

    let best = 0;

    if (final) {
        try {
            best = Math.max(
                totalScore,
                Number(
                    localStorage.getItem('nutcrackerBest') || 0
                )
            );

            localStorage.setItem(
                'nutcrackerBest',
                String(best)
            );
        }
        catch {
            best = totalScore;
        }
    }

    $('resultIcon').textContent = win ? '✦' : '❄';

    $('resultTag').textContent = win
        ? (
            final
                ? 'Эпилог · Сказка завершена'
                : `Глава ${levelIndex + 1} пройдена`
        )
        : 'Попробуй ещё раз';

    $('resultTitle').textContent = win
        ? (
            final
                ? 'Рождество спасено!'
                : 'Ворота открыты!'
        )
        : 'Щелкунчик замёрз';

    $('resultText').textContent = win
        ? (
            final
                ? 'Сердце зимы снова сияет. Мышиный король отступил, игрушки ожили, и во дворце зажглись рождественские огни.'
                : 'Ты разгадала снежные загадки. Следующая глава ждёт тебя.'
        )
        : 'Жизни закончились. Используй снежные шары против стражей и попробуй снова.';

    $('resultStats').replaceChildren(
        ...[
            ['Очки', points],
            ['Время', timeText(Date.now() - started)],
            ['Ходы в главе', state.moves],
            ...(final ? [['Рекорд', best]] : [])
        ].map(([label, value]) => {
            const d = document.createElement('div');

            d.textContent = label;

            const b = document.createElement('b');

            b.textContent = value;

            d.append(b);

            return d;
        })
    );

    $('resultAction').textContent = win
        ? (
            final
                ? 'Играть снова'
                : 'Следующая глава ›'
        )
        : 'Повторить главу';

    $('resultAction').onclick = () =>
        win
            ? (
                final
                    ? startGame()
                    : newLevel(levelIndex + 1)
            )
            : newLevel(levelIndex);

    show('result');

    tone(win ? 660 : 170, .3);

    if (win)
        setTimeout(() => tone(880, .22), 180);
}

function drawImage(name, x, y, w, h, flip = false) {
    const im = images[name];

    if (!im || !im.complete || !im.naturalWidth)
        return false;

    if (flip) {
        ctx.save();
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(im, 0, 0, w, h);
        ctx.restore();
    }
    else {
        ctx.drawImage(im, x, y, w, h);
    }

    return true;
}

function drawCell(x, y) {
    const p = { x, y },
        wall = isWall(p),
        ice = current().ice.some(t =>
            same(point(t), p)
        );

    ctx.fillStyle = wall
        ? '#47536e'
        : ice
            ? '#9cc8e7'
            : '#9ca1bc';

    ctx.fillRect(
        x * SIZE,
        y * SIZE,
        SIZE,
        SIZE
    );

    drawImage(
        wall ? 'wall' : ice ? 'ice' : 'floor',
        x * SIZE,
        y * SIZE,
        SIZE,
        SIZE
    );

    ctx.strokeStyle = '#18253b38';

    ctx.strokeRect(
        x * SIZE + .5,
        y * SIZE + .5,
        SIZE - 1,
        SIZE - 1
    );
}

function drawPlate(p) {
    const active =
        state.balls.some(b => same(b, p));

    const x = p.x * SIZE,
        y = p.y * SIZE;

    ctx.fillStyle = active
        ? '#387e69'
        : '#93613e';

    ctx.fillRect(x + 7, y + 7, 50, 50);

    ctx.strokeStyle = active
        ? '#a5f5cd'
        : '#f5cf84';

    ctx.lineWidth = 3;

    ctx.strokeRect(x + 10, y + 10, 44, 44);

    ctx.fillStyle = active
        ? '#b5ffe0'
        : '#ffe6aa';

    ctx.font = '30px Georgia';
    ctx.textAlign = 'center';

    ctx.fillText('❄', x + 32, y + 43);
}

function drawEnemy(e) {
    const x = e.x * SIZE,
        y = e.y * SIZE,
        king = e.type === 'king';

    if (
        !drawImage(
            e.type,
            x + 5,
            y - (king ? 15 : 0),
            54,
            king ? 77 : 60
        )
    ) {
        ctx.fillStyle = king
            ? '#9a5078'
            : '#746a82';

        ctx.beginPath();

        ctx.arc(
            x + 32,
            y + 34,
            19,
            0,
            Math.PI * 2
        );

        ctx.fill();

        ctx.font = '30px serif';
        ctx.textAlign = 'center';

        ctx.fillText(
            king ? '♛' : '♟',
            x + 32,
            y + 43
        );
    }
}

function render(now = performance.now()) {
    if (!state || stage !== 'gameScreen')
        return;

    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++)
            drawCell(x, y);

    for (const p of current().plates)
        drawPlate(point(p));

    for (const [x, y, type] of current().decor) {
        drawImage(
            type,
            x * SIZE - 6,
            y * SIZE - 22,
            type === 'tree' ? 60 : 42,
            type === 'tree' ? 78 : 44
        );
    }

    const door = point(current().door),
        dx = door.x * SIZE,
        dy = door.y * SIZE;

    if (open()) {
        ctx.fillStyle = '#183f42';

        ctx.fillRect(
            dx + 5,
            dy + 3,
            54,
            60
        );

        ctx.strokeStyle = '#ffe3a4';
        ctx.lineWidth = 4;

        ctx.strokeRect(
            dx + 5,
            dy + 3,
            54,
            60
        );

        ctx.fillStyle = '#ffedb0';
        ctx.font = '30px Georgia';
        ctx.textAlign = 'center';

        ctx.fillText(
            '✦',
            dx + 32,
            dy + 42
        );
    }
    else {
        drawImage(
            'door',
            dx + 2,
            dy - 20,
            60,
            84
        );
    }

    const objects = [
        ...state.balls.map((b, i) => ({
            type: 'snow',
            p: b,
            i
        })),

        ...state.enemies.map(e => ({
            type: 'enemy',
            p: e
        })),

        {
            type: 'hero',
            p: state.hero
        }
    ].sort((a, b) => a.p.y - b.p.y);

    for (const o of objects) {
        let p = o.p,
            x = p.x * SIZE,
            y = p.y * SIZE;

        if (o.type === 'snow') {
            if (
                animation &&
                animation.index === o.i
            ) {
                const t = Math.min(
                    1,
                    (now - animation.at) / 115
                );

                x = (
                    animation.from.x +
                    (animation.to.x - animation.from.x) * t
                ) * SIZE;

                y = (
                    animation.from.y +
                    (animation.to.y - animation.from.y) * t
                ) * SIZE;

                if (t >= 1)
                    animation = null;
            }

            drawImage(
                'snow',
                x + 6,
                y + 7,
                52,
                52
            );
        }
        else if (o.type === 'enemy') {
            drawEnemy(p);
        }
        else {
            drawImage(
                'hero',
                x + 13,
                y - 10,
                38,
                68,
                lastDir < 0
            );
        }
    }

    if (now < flash) {
        ctx.fillStyle = '#c1324a55';

        ctx.fillRect(
            0,
            0,
            canvas.width,
            canvas.height
        );
    }
}

function frame(t) {
    if (
        stage === 'gameScreen' &&
        (animation || t < flash + 80)
    )
        render(t);

    requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

function ensureAudio() {
    if (!soundOn)
        return null;

    try {
        audio ??= new (
            window.AudioContext ||
            window.webkitAudioContext
        )();

        if (audio.state === 'suspended')
            audio.resume();

        return audio;
    }
    catch {
        return null;
    }
}

function tone(
    freq,
    duration = .14,
    volume = .045
) {
    const a = ensureAudio();

    if (!a)
        return;

    const o = a.createOscillator(),
        g = a.createGain(),
        t = a.currentTime;

    o.type = 'sine';
    o.frequency.value = freq;

    g.gain.setValueAtTime(0, t);

    g.gain.linearRampToValueAtTime(
        volume,
        t + .015
    );

    g.gain.exponentialRampToValueAtTime(
        .001,
        t + duration
    );

    o.connect(g);
    g.connect(a.destination);

    o.start(t);
    o.stop(t + duration + .02);
}

let noteIndex = 0;

const melody = [
    392, 494, 587, 494,
    440, 523, 659, 523,
    392, 494, 587, 784,
    659, 523, 494, 0
];

function startMusic() {
    if (!soundOn || musicTimer)
        return;

    ensureAudio();

    musicTimer = setInterval(() => {
        if (
            stage === 'menu' ||
            stage === 'story' ||
            stage === 'gameScreen' ||
            stage === 'result'
        ) {
            const f =
                melody[noteIndex++ % melody.length];

            if (f)
                tone(f, .42, .018);
        }
    }, 430);
}

$('sound').onclick = () => {
    soundOn = !soundOn;

    $('sound').textContent = soundOn
        ? '♫ Звук'
        : '♪ Без звука';

    if (soundOn) {
        startMusic();
    }
    else {
        clearInterval(musicTimer);
        musicTimer = null;
    }
};

$('play').onclick = () => {
    show('story');
    startMusic();
};

$('begin').onclick = startGame;

$('home').onclick = () =>
    show('menu');

$('resultHome').onclick = () =>
    show('menu');

$('reset').onclick = () =>
    newLevel(levelIndex);

$('undo').onclick = undo;

for (const id of ['helpMenu', 'helpGame'])
    $(id).onclick = () =>
        $('help').showModal();

$('closeHelp').onclick = () =>
    $('help').close();

document.querySelectorAll('[data-dir]').forEach(b =>
    b.onclick = () =>
        move(
            ...b.dataset.dir.split(',').map(Number)
        )
);

document.addEventListener('keydown', e => {
    if (
        stage !== 'gameScreen' ||
        $('help').open
    )
        return;

    const k = e.key.toLowerCase();

    const dirs = {
        arrowup: [0, -1],
        w: [0, -1],

        arrowdown: [0, 1],
        s: [0, 1],

        arrowleft: [-1, 0],
        a: [-1, 0],

        arrowright: [1, 0],
        d: [1, 0],

        'ц': [0, -1],
        'ы': [0, 1],
        'ф': [-1, 0],
        'в': [1, 0]
    };

    if (dirs[k]) {
        e.preventDefault();
        move(...dirs[k]);
    }
    else if (k === 'z' || k === 'я') {
        undo();
    }
    else if (k === 'r' || k === 'к') {
        newLevel(levelIndex);
    }
});

for (const n of assetNames) {
    const im = new Image();

    images[n] = im;

    im.onload = () => render();

    im.src = `assets/${n}.png`;
}
