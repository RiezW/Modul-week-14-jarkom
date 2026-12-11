
        /* =========================================================================
           NAVIGASI HALAMAN AWAL, GAME, DAN MATERI
        ========================================================================= */
        function enterGame() {
            document.getElementById('home-screen').classList.add('hidden');
            document.getElementById('learning-screen').classList.add('hidden');
            toggleBriefingModal(true);
        }

        function openLearning() {
            document.getElementById('home-screen').classList.add('hidden');
            document.getElementById('learning-screen').classList.remove('hidden');
            switchLearningMaterial('1');
        }

        function backToHome() {
            document.getElementById('learning-screen').classList.add('hidden');
            document.getElementById('home-screen').classList.remove('hidden');
        }

        /* =========================================================================
           1. DATA KONSTELASI 16-QAM ([I][I][Q][Q] GRAY CODE)
        ========================================================================= */
        const I_LEVELS = [
            { bits: '00', val: -3, x: -3 },
            { bits: '01', val: -1, x: -1 },
            { bits: '11', val:  1, x:  1 },
            { bits: '10', val:  3, x:  3 }
        ];

        // Pada meja 3D: sumbu Q berjalan dari bawah/depan (+Z = -3) ke atas/belakang (-Z = +3)
        // Sehingga dari tampak atas (Top View), baris paling atas adalah Q = 10 (+3) dan paling bawah Q = 00 (-3)
        const Q_LEVELS = [
            { bits: '10', val:  3, z: -3 }, // Baris atas
            { bits: '11', val:  1, z: -1 },
            { bits: '01', val: -1, z:  1 },
            { bits: '00', val: -3, z:  3 }  // Baris bawah
        ];

        const NODES_DATA = [];
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                const iObj = I_LEVELS[c];
                const qObj = Q_LEVELS[r];
                const bits = iObj.bits + qObj.bits;
                const amp = Math.hypot(iObj.val, qObj.val);
                let phaseDeg = (Math.atan2(qObj.val, iObj.val) * 180) / Math.PI;
                if (phaseDeg < 0) phaseDeg += 360;

                let quad = 1;
                if (iObj.val < 0 && qObj.val > 0) quad = 2;
                else if (iObj.val < 0 && qObj.val < 0) quad = 3;
                else if (iObj.val > 0 && qObj.val < 0) quad = 4;

                NODES_DATA.push({
                    id: r * 4 + c,
                    row: r,
                    col: c,
                    iBits: iObj.bits,
                    qBits: qObj.bits,
                    iVal: iObj.val,
                    qVal: qObj.val,
                    x: iObj.x,
                    z: qObj.z,
                    bits,
                    amp,
                    phaseDeg,
                    quad
                });
            }
        }

        /* =========================================================================
           2. STATE GAME & THREE.JS OBJECTS
        ========================================================================= */
        let scene, camera, renderer, controls, raycaster, mouse;
        let spaceScene, spaceCamera, spacePlanet, spaceRing, spaceMoon, spaceAsteroids;
        let constLines = [];           // garis peta bintang yang bisa menyala
        let nodeMeshes = [];           // 16 clickable 3D spheres/pads
        let holoSprites = [];          // 3D sprite labels (hidden by default, shown in Mode Panitia)
        let activeTokensGroup;         // Group for dropped 3D pucks (#1, #2, #3)
        let vectorGroup;               // Group for 3D vector rod & cone arrow
        let waveGroup;                 // Group for rising 3D helical wave & side-wall projections

        let moderatorMode = false;
        let currentMode = 'modulator'; // 'modulator' | 'demodulator' | 'relay' | 'noise'
        let arcadeType = 'qam';
        let modulationType = 'PSK';
        let modulationBits = '';
        let modulationSlots = Array(10).fill(null);
        let modulationSolved = false;
        let rateQuestionIndex = 0;
        let rateCorrectCount = 0;
        let rateQuestionAnswered = false;
        const RATE_QUESTIONS = [
            { kind: 'story', prompt: 'Sebuah pemancar 16-QAM mengirim 1000 simbol setiap detik. Berapa bit rate yang dihasilkan?', answer: 4000, unit: 'bit/s', explanation: '16-QAM membawa 4 bit per simbol, jadi 1000 × 4 = 4000 bit/s.' },
            { kind: 'graph', prompt: 'Berdasarkan grafik, berapa bit rate sinyal tersebut?', bits: '10110010', duration: 1, answer: 8, unit: 'bit/s', explanation: 'Grafik menunjukkan 8 bit selama 1 detik, jadi bit rate-nya 8 bit/s.' },
            { kind: 'story', prompt: 'Penerima QPSK mendapatkan data dengan bit rate 4800 bit/s. Berapa baud rate sinyal tersebut?', answer: 2400, unit: 'baud', explanation: 'QPSK membawa 2 bit per simbol, jadi 4800 ÷ 2 = 2400 baud.' },
            { kind: 'graph', prompt: 'Berdasarkan grafik, hitung jumlah bit per detik.', bits: '110010', duration: 2, answer: 3, unit: 'bit/s', explanation: 'Grafik menunjukkan 6 bit selama 2 detik, jadi bit rate-nya 6 ÷ 2 = 3 bit/s.' },
            { kind: 'story', prompt: 'Sebuah sensor memakai 8-PSK dan mengirim 1500 simbol per detik. Berapa bit rate sensor?', answer: 4500, unit: 'bit/s', explanation: '8-PSK membawa 3 bit per simbol, jadi 1500 × 3 = 4500 bit/s.' }
        ];
        let score = 0;
        let combo = 0;
        let audioEnabled = true;
        let audioCtx = null;

        let activeSignalNode = NODES_DATA[3]; // Default (+3, +3) -> 1010
        let challengeSolved = false;
        let targetNode = null;
        let demodBits = ['0', '0', '0', '0'];

        // Estafet 12-Bit state
        let relaySubMode = 'tx'; // 'tx' | 'rx'
        let relaySequence = [];
        let placedRelayNodes = [];
        let baudBonusAnswered = false;

        // Derau AWGN state
        let awgnState = null;

        // Animation state
        let waveTime = 0;
        let cameraSasaranPos = new THREE.Vector3(6.8, 7.6, 8.6);
        let cameraLookSasaran = new THREE.Vector3(0, 1.8, 0);
        let isCameraTransitioning = false;
        let warmupMode = 'ASK';

        /* =========================================================================
           3. WEB AUDIO API SYNTHESIZER
        ========================================================================= */
        function initAudio() {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            if (audioCtx.state === 'suspended') audioCtx.resume();
        }

        function toggleAudio() {
            audioEnabled = !audioEnabled;
            const btn = document.getElementById('btn-audio');
            btn.textContent = audioEnabled ? '\u{1F50A}' : '\u{1F507}';
            btn.classList.toggle('text-slate-500', !audioEnabled);
            btn.classList.toggle('text-sky-400', audioEnabled);
        }

        function playTone(freq = 540, dur = 0.14, type = 'sine', vol = 0.14) {
            if (!audioEnabled) return;
            try {
                initAudio();
                const now = audioCtx.currentTime;
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = type;
                osc.frequency.setValueAtTime(freq, now);
                gain.gain.setValueAtTime(vol, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start(now);
                osc.stop(now + dur);
            } catch (e) {}
        }

        function playWinChime() {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
                setTimeout(() => playTone(f, 0.22, 'triangle', 0.16), idx * 70);
            });
        }

        function playErrorBuzz() {
            playTone(210, 0.25, 'sawtooth', 0.13);
        }

        /* =========================================================================
           4. INISIALISASI SCENE 3D THREE.JS & HOLOGRAPHIC BOARD
        ========================================================================= */
        function createTextSprite(text, color = '#38bdf8', bgColor = 'rgba(15, 23, 42, 0.9)', scale = 1.2) {
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 128;
            const ctx = canvas.getContext('2d');

            ctx.fillStyle = bgColor;
            ctx.beginPath();
            ctx.roundRect(24, 24, 208, 80, 22);
            ctx.fill();

            ctx.strokeStyle = color;
            ctx.lineWidth = 5;
            ctx.stroke();

            ctx.fillStyle = color;
            ctx.font = 'bold 46px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, 128, 66);

            const tex = new THREE.CanvasTexture(canvas);
            const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
            const sprite = new THREE.Sprite(mat);
            sprite.scale.set(scale * 1.4, scale * 0.7, 1);
            return sprite;
        }

        function initThreeScene() {
            const container = document.getElementById('three-container');
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x070416);
            scene.fog = new THREE.FogExp2(0x120a2e, 0.008);

            camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 120);
            camera.position.copy(cameraSasaranPos);

            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            container.appendChild(renderer.domElement);

            // Separate Three.js scene for Materi 1 and 3: it reuses the QAM
            // space aesthetic without drawing the constellation arena.
            spaceScene = new THREE.Scene();
            spaceScene.background = new THREE.Color(0x070416);
            spaceCamera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 240);
            spaceCamera.position.set(0, 0, 0);
            spaceCamera.lookAt(0, 0, -60);
            spaceScene.add(new THREE.AmbientLight(0xc4b5fd, 1.4));
            const spaceLight = new THREE.PointLight(0xf0abfc, 2.2, 100);
            spaceLight.position.set(-24, 10, -48);
            spaceScene.add(spaceLight);

            const spaceStarCount = 2200;
            const spaceStarPositions = new Float32Array(spaceStarCount * 3);
            const spaceStarColors = new Float32Array(spaceStarCount * 3);
            const spacePalette = [[1, 1, 1], [.72, .66, 1], [1, .78, .42], [.42, .88, 1]];
            for (let i = 0; i < spaceStarCount; i++) {
                const z = -24 - Math.random() * 150;
                const spread = Math.abs(z) * .72;
                spaceStarPositions.set([(Math.random() * 2 - 1) * spread, (Math.random() * 2 - 1) * spread * .62, z], i * 3);
                spaceStarColors.set(spacePalette[Math.floor(Math.random() * spacePalette.length)], i * 3);
            }
            const spaceStarGeometry = new THREE.BufferGeometry();
            spaceStarGeometry.setAttribute('position', new THREE.BufferAttribute(spaceStarPositions, 3));
            spaceStarGeometry.setAttribute('color', new THREE.BufferAttribute(spaceStarColors, 3));
            const spaceStars = new THREE.Points(spaceStarGeometry, new THREE.PointsMaterial({ size: 1.05, vertexColors: true, sizeAttenuation: false, fog: false }));
            spaceScene.add(spaceStars);

            const nebulaCanvas = document.createElement('canvas');
            nebulaCanvas.width = nebulaCanvas.height = 128;
            const nebulaContext = nebulaCanvas.getContext('2d');
            const nebulaGradient = nebulaContext.createRadialGradient(64, 64, 0, 64, 64, 64);
            nebulaGradient.addColorStop(0, 'rgba(207, 100, 255, .7)');
            nebulaGradient.addColorStop(.38, 'rgba(99, 65, 210, .26)');
            nebulaGradient.addColorStop(1, 'rgba(30, 20, 90, 0)');
            nebulaContext.fillStyle = nebulaGradient;
            nebulaContext.fillRect(0, 0, 128, 128);
            const nebulaTexture = new THREE.CanvasTexture(nebulaCanvas);
            [[-27, 13, -74, 58], [28, -9, -93, 72], [3, 25, -125, 86]].forEach(([x, y, z, size], index) => {
                const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTexture, color: index === 1 ? 0x67e8f9 : 0xffffff, transparent: true, opacity: .48, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
                sprite.position.set(x, y, z);
                sprite.scale.set(size, size * .72, 1);
                spaceScene.add(sprite);
            });

            const spacePlanetCanvas = document.createElement('canvas');
            spacePlanetCanvas.width = 8;
            spacePlanetCanvas.height = 256;
            const spacePlanetContext = spacePlanetCanvas.getContext('2d');
            const spaceBands = ['#4c1d95', '#7c3aed', '#c084fc', '#f0abfc', '#fb923c', '#fbbf24', '#6d28d9'];
            for (let y = 0; y < 256; y++) {
                spacePlanetContext.fillStyle = spaceBands[Math.floor((y / 256) * spaceBands.length + Math.sin(y * .08) * .7 + 7) % spaceBands.length];
                spacePlanetContext.fillRect(0, y, 8, 1);
            }
            spacePlanet = new THREE.Mesh(new THREE.SphereGeometry(8, 48, 32), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(spacePlanetCanvas), roughness: .88 }));
            spacePlanet.position.set(-29, 13, -79);
            spaceScene.add(spacePlanet);
            spaceRing = new THREE.Mesh(new THREE.RingGeometry(10, 15, 96), new THREE.MeshBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: .48, side: THREE.DoubleSide }));
            spaceRing.position.copy(spacePlanet.position);
            spaceRing.rotation.set(Math.PI / 2.8, .24, 0);
            spaceScene.add(spaceRing);
            spaceMoon = new THREE.Mesh(new THREE.SphereGeometry(2.1, 24, 16), new THREE.MeshStandardMaterial({ color: 0x99f6e4, roughness: .9, emissive: 0x164e63, emissiveIntensity: .35 }));
            spaceMoon.position.set(28, 12, -65);
            spaceScene.add(spaceMoon);

            spaceAsteroids = new THREE.Group();
            const spaceRockMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.42, 0), new THREE.MeshStandardMaterial({ color: 0xa895d4, roughness: .95, flatShading: true }), 56);
            const spaceRockDummy = new THREE.Object3D();
            for (let i = 0; i < 56; i++) {
                spaceRockDummy.position.set((Math.random() - .5) * 70, (Math.random() - .5) * 44, -32 - Math.random() * 90);
                spaceRockDummy.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
                spaceRockDummy.scale.setScalar(.35 + Math.random() * 1.15);
                spaceRockDummy.updateMatrix();
                spaceRockMesh.setMatrixAt(i, spaceRockDummy.matrix);
            }
            spaceAsteroids.add(spaceRockMesh);
            spaceScene.add(spaceAsteroids);

            controls = new THREE.OrbitControls(camera, renderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.07;
            controls.maxPolarAngle = Math.PI * 0.48; // Mencegah kamera tembus ke bawah meja
            controls.minDistance = 5;
            controls.maxDistance = 24;
            controls.target.copy(cameraLookSasaran);
            controls.addEventListener('start', () => { isCameraTransitioning = false; });

            raycaster = new THREE.Raycaster();
            mouse = new THREE.Vector2();

            // Pencahayaan Antariksa
            scene.add(new THREE.AmbientLight(0xc4b5fd, 0.95));
            const keyLight = new THREE.DirectionalLight(0xfff1c9, 1.6); keyLight.position.set(8, 16, 10); scene.add(keyLight);
            const rimLight = new THREE.DirectionalLight(0xe879f9, 1.4); rimLight.position.set(-10, 8, -8); scene.add(rimLight);

            // Medan bintang
            const starN = 1800, sPos = new Float32Array(starN * 3), sCol = new Float32Array(starN * 3);
            const starPalette = [[1,1,1],[.78,.7,1],[1,.85,.55],[.6,.95,.9]];
            for (let i = 0; i < starN; i++) {
                const r = 60 + Math.random() * 50, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
                sPos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
                sCol.set(starPalette[Math.floor(Math.random() * 4)], i * 3);
            }
            const starGeo = new THREE.BufferGeometry();
            starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
            starGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
            const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, fog: false }));
            scene.add(stars);

            // Awan nebula (sprite gradasi aditif)
            const glowTex = (rgb) => {
                const c = document.createElement('canvas'); c.width = c.height = 128;
                const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
                gr.addColorStop(0, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`);
                g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
                return new THREE.CanvasTexture(c);
            };
            [['232,121,249', -30, 14, -50, 70], ['45,212,191', 34, 6, -46, 60], ['251,146,60', 8, 24, -62, 55], ['99,102,241', -36, -2, 28, 60]].forEach(([rgb, x, y, z, s]) => {
                const n = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(rgb), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
                n.position.set(x, y, z); n.scale.set(s, s, 1); scene.add(n);
            });

            // Planet raksasa bercincin + bulan
            const pc = document.createElement('canvas'); pc.width = 8; pc.height = 256;
            const pg = pc.getContext('2d'), bands = ['#7c3aed', '#c084fc', '#f0abfc', '#fb923c', '#fbbf24', '#e879f9', '#6d28d9'];
            for (let y = 0; y < 256; y++) { pg.fillStyle = bands[Math.floor((y / 256) * 7 + Math.sin(y * .09) * .6 + 7) % 7]; pg.fillRect(0, y, 8, 1); }
            const planet = new THREE.Mesh(new THREE.SphereGeometry(8, 48, 32), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(pc), roughness: .85, fog: false }));
            planet.position.set(-30, 12, -44); scene.add(planet);
            const ring = new THREE.Mesh(new THREE.RingGeometry(11, 17, 96), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: .32, side: THREE.DoubleSide, fog: false }));
            ring.position.copy(planet.position); ring.rotation.x = Math.PI / 2.4; ring.rotation.y = .3; scene.add(ring);
            const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), new THREE.MeshStandardMaterial({ color: 0x99f6e4, roughness: .9, fog: false }));
            moon.position.set(32, 15, -36); scene.add(moon);

            // Sabuk asteroid mengorbit stasiun
            const asteroidGroup = new THREE.Group();
            const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({ color: 0x8b7bb8, roughness: .95, flatShading: true }), 110);
            const dummy = new THREE.Object3D();
            for (let i = 0; i < 110; i++) {
                const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 5;
                dummy.position.set(Math.cos(a) * r, (Math.random() - .5) * 3, Math.sin(a) * r);
                dummy.rotation.set(Math.random() * 6, Math.random() * 6, 0);
                dummy.scale.setScalar(.4 + Math.random() * 1.2); dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
            }
            asteroidGroup.add(rocks); scene.add(asteroidGroup);

            // Cincin orbit di bawah dek + empat menara antena di sudut
            [7.2, 10, 13.2].forEach((r, k) => {
                const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, -0.3, Math.sin(a) * r)); }
                scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: k === 1 ? 0x2dd4bf : 0xa78bfa, transparent: true, opacity: .5 })));
            });
            const beaconMats = [];
            [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4]].forEach(([x, z]) => {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.4, 12), new THREE.MeshStandardMaterial({ color: 0x4c1d95, metalness: .7, roughness: .3 }));
                post.position.set(x, 0.55, z); scene.add(post);
                const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 1 }));
                tip.position.set(x, 1.35, z); scene.add(tip); beaconMats.push(tip.material);
            });

            // Konstelasi: tiap titik jadi bintang bercahaya, tetangga dihubungkan garis peta bintang
            const starGlow = glowTex('253,224,138');
            const lineMat = new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.55 });
            NODES_DATA.forEach(nd => {
                const sg = new THREE.Sprite(new THREE.SpriteMaterial({ map: starGlow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
                const dock = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.02, 8, 40), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.75 }));
                dock.rotation.x = Math.PI / 2; dock.position.set(nd.x, 0.115, nd.z); scene.add(dock);
                sg.position.set(nd.x, 0.2, nd.z); sg.scale.set(1.9, 1.9, 1); scene.add(sg);
                NODES_DATA.forEach(o => {
                    const adj = (o.row === nd.row && o.col === nd.col + 1) || (o.col === nd.col && o.row === nd.row + 1);
                    if (adj) { const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(nd.x, 0.07, nd.z), new THREE.Vector3(o.x, 0.07, o.z)]), new THREE.LineBasicMaterial({ color: 0xc4b5fd, transparent: true, opacity: 0.4 })); ln.userData = { a: nd.id, b: o.id }; scene.add(ln); constLines.push(ln); }
                });
            });
            const bursts = [];
            window.spawnBurst = (node, color) => {
                const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
                ring.rotation.x = -Math.PI / 2; ring.position.set(node.x, 0.16, node.z); scene.add(ring); bursts.push({ ring, age: 0 });
            };
            const shooter = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, fog: false, depthWrite: false }));
            shooter.rotation.z = -0.42; scene.add(shooter); let shootT = -1;
            window.spaceTick = (t) => {
                for (let i = bursts.length - 1; i >= 0; i--) {
                    const b = bursts[i]; b.age += 0.03; b.ring.scale.setScalar(1 + b.age * 5); b.ring.material.opacity = Math.max(0, 0.95 - b.age);
                    if (b.age >= 0.95) { scene.remove(b.ring); b.ring.geometry.dispose(); b.ring.material.dispose(); bursts.splice(i, 1); }
                }
                if (shootT < 0 && Math.random() < 0.004) { shootT = 0; shooter.position.set(-30 + Math.random() * 30, 20 + Math.random() * 8, -45); }
                if (shootT >= 0) {
                    shootT += 0.018; shooter.position.x += 1.3; shooter.position.y -= 0.55; shooter.material.opacity = Math.sin(Math.min(shootT, 1) * Math.PI) * 0.9;
                    if (shootT >= 1) { shootT = -1; shooter.material.opacity = 0; }
                }
                stars.rotation.y = t * 0.004; planet.rotation.y = t * 0.012; ring.rotation.z = t * 0.004;
                moon.position.x = 32 + Math.sin(t * 0.05) * 3; asteroidGroup.rotation.y = t * 0.02;
                beaconMats.forEach((m, i) => { m.emissiveIntensity = 0.6 + 0.5 * Math.sin(t * 2 + i * 1.6); });
            };

            // 1. PAPAN FISIK AKRILIK 16-QAM (8.8 x 8.8 unit)
            const boardGeo = new THREE.BoxGeometry(8.8, 0.24, 8.8);
            const boardMat = new THREE.MeshStandardMaterial({
                color: 0x303644,
                metalness: 0.25,
                roughness: 0.75
            });
            const boardMesh = new THREE.Mesh(boardGeo, boardMat);
            boardMesh.position.y = -0.12;
            scene.add(boardMesh);

            // Bingkai Neon Dek
            const edges = new THREE.EdgesGeometry(boardGeo);
            const edgeLines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xfde68a }));
            edgeLines.position.copy(boardMesh.position);
            scene.add(edgeLines);

            // ===== LANDASAN PELUNCURAN: bingkai garis bahaya, lampu landasan, menara & roket =====
            const hc = document.createElement('canvas'); hc.width = 64; hc.height = 32;
            const hg = hc.getContext('2d'); hg.fillStyle = '#fbbf24'; hg.fillRect(0, 0, 64, 32); hg.fillStyle = '#111827';
            for (let k = -1; k < 5; k++) { hg.beginPath(); hg.moveTo(k * 16, 32); hg.lineTo(k * 16 + 8, 32); hg.lineTo(k * 16 + 40, 0); hg.lineTo(k * 16 + 32, 0); hg.fill(); }
            const hazardTex = new THREE.CanvasTexture(hc); hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping; hazardTex.repeat.set(14, 1);
            const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 });
            [[9.6, 0.4, 0, -4.6], [9.6, 0.4, 0, 4.6], [0.4, 8.8, -4.6, 0], [0.4, 8.8, 4.6, 0]].forEach(([w, d, x, z]) => {
                const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, d), hazardMat); strip.position.set(x, -0.11, z); scene.add(strip);
            });
            const padRing = new THREE.Mesh(new THREE.RingGeometry(4.12, 4.2, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
            padRing.rotation.x = -Math.PI / 2; padRing.position.y = 0.012; scene.add(padRing);

            // Lampu landasan berkedip bergantian mengelilingi pelat
            const runwayLights = [];
            const perim = [];
            for (let k = 0; k < 8; k++) perim.push([-3.85 + k * 1.1, -4.12]);
            for (let k = 0; k < 8; k++) perim.push([4.12, -3.85 + k * 1.1]);
            for (let k = 0; k < 8; k++) perim.push([3.85 - k * 1.1, 4.12]);
            for (let k = 0; k < 8; k++) perim.push([-4.12, 3.85 - k * 1.1]);
            perim.forEach(([x, z]) => {
                const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true }));
                l.position.set(x, 0.05, z); scene.add(l); runwayLights.push(l);
            });

            // Landasan servis, menara peluncur, dan roket
            const RX = -7.0, RZ = -5.8;
            const apron = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.2, 40), new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.8 }));
            apron.position.set(RX, -0.15, RZ); scene.add(apron);
            const apronRing = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.92, 64), new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide }));
            apronRing.rotation.x = -Math.PI / 2; apronRing.position.set(RX, -0.04, RZ); scene.add(apronRing);
            const steel = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.6, roughness: 0.4 });
            const tower = new THREE.Group(); tower.position.set(RX + 1.35, 0, RZ);
            [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([x, z]) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.4, 0.14), steel); p.position.set(x, 3.1, z); tower.add(p); });
            for (let y = 0.8; y < 6.4; y += 1.1) {
                [[0, -0.45, 1, 0], [0, 0.45, 1, 0], [-0.45, 0, 0, 1], [0.45, 0, 0, 1]].forEach(([x, z, sx, sz]) => {
                    const b = new THREE.Mesh(new THREE.BoxGeometry(sx ? 0.9 : 0.07, 0.07, sz ? 0.9 : 0.07), steel); b.position.set(x, y, z); tower.add(b);
                });
            }
            const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.2), steel); arm.position.set(-0.9, 4.2, 0); tower.add(arm);
            const towerLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e })); towerLight.position.set(0, 6.5, 0); tower.add(towerLight);
            scene.add(tower);

            const rocket = new THREE.Group(); rocket.position.set(RX, 0, RZ);
            const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.2, roughness: 0.35 });
            const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
            const rBody = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 4.2, 28), hullMat); rBody.position.y = 2.5; rocket.add(rBody);
            const rNose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 28), redMat); rNose.position.y = 5.3; rocket.add(rNose);
            const rBand = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.565, 0.3, 28), new THREE.MeshStandardMaterial({ color: 0xf97316 })); rBand.position.y = 1.5; rocket.add(rBand);
            const rWin = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.8 })); rWin.position.set(0, 3.9, 0.5); rocket.add(rWin);
            for (let k = 0; k < 4; k++) {
                const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.1, 0.75), redMat);
                const ang = k * Math.PI / 2; fin.position.set(Math.cos(ang) * 0.72, 0.95, Math.sin(ang) * 0.72); fin.rotation.y = -ang; rocket.add(fin);
            }
            const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.45, 18), new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.7 })); nozzle.position.y = 0.45; rocket.add(nozzle);
            const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.2, 14), new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
            flame.rotation.x = Math.PI; flame.position.y = -0.75; flame.visible = false; rocket.add(flame);
            const flameLight = new THREE.PointLight(0xffa94d, 0, 12); flameLight.position.y = -0.5; rocket.add(flameLight);
            scene.add(rocket);

            // Lampu di enam sudut tiap landasan
            const bayLamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }), 96);
            const lampDummy = new THREE.Object3D(); let lampI = 0;
            NODES_DATA.forEach(nd => { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; lampDummy.position.set(nd.x + Math.sin(a) * 0.6, 0.115, nd.z + Math.cos(a) * 0.6); lampDummy.updateMatrix(); bayLamps.setMatrixAt(lampI++, lampDummy.matrix); } });
            scene.add(bayLamps);

            // Properti spaceport di sela-sela landasan: tangki, peti, radar, panel surya, antena, lampu sorot
            const white = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5 }), gray = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.5, roughness: 0.5 });
            const blinkers = [];
            const makeProp = (type) => {
                const g = new THREE.Group();
                if (type === 0) { // tangki bahan bakar
                    const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.5, 16), white); tk.position.y = 0.25; g.add(tk);
                    const top = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white); top.position.y = 0.5; g.add(top);
                    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.1, 16), new THREE.MeshStandardMaterial({ color: 0xdc2626 })); band.position.y = 0.3; g.add(band);
                } else if (type === 1) { // tumpukan peti kargo
                    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.34), new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.7 })); c1.position.y = 0.15; g.add(c1);
                    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.3), new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.7 })); c2.position.set(0.04, 0.42, 0); c2.rotation.y = 0.5; g.add(c2);
                } else if (type === 2) { // antena parabola radar
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.4, 8), gray); post.position.y = 0.2; g.add(post);
                    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide, metalness: 0.3 }));
                    dish.position.y = 0.5; dish.rotation.order = 'YXZ'; dish.rotation.x = -0.9; dish.name = 'dish'; g.add(dish);
                } else if (type === 3) { // panel surya
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), gray); post.position.y = 0.15; g.add(post);
                    const pnl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.42), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: 0x1e3a8a, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.25 }));
                    pnl.position.y = 0.38; pnl.rotation.x = -0.5; g.add(pnl);
                } else if (type === 4) { // tiang antena berkedip
                    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, 1.1, 8), gray); mast.position.y = 0.55; g.add(mast);
                    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true })); tip.position.y = 1.12; g.add(tip); blinkers.push(tip);
                } else { // lampu sorot
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 8), gray); post.position.y = 0.35; g.add(post);
                    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: 0xfef3c7 })); head.position.y = 0.74; head.rotation.x = 0.4; g.add(head);
                }
                return g;
            };
            const dishes = [];
            [[-2, -2, 0], [2, -2, 3], [-2, 2, 4], [2, 2, 2], [-2, 0, 5], [2, 0, 1], [0, -2, 3], [0, 2, 0]].forEach(([x, z, type], i) => {
                const p = makeProp(type); p.position.set(x, 0, z); p.rotation.y = i * 0.9; scene.add(p);
                const d = p.getObjectByName('dish'); if (d) dishes.push(d);
            });

            const rk = { phase: 'idle', vy: 0 };
            window.launchRocket = () => { if (rk.phase === 'idle') { rk.phase = 'up'; rk.vy = 0.01; } };
            window.landRocket = () => { if (rk.phase === 'away') { rk.phase = 'down'; rocket.visible = true; rocket.position.y = 20; } };
            window.padTick = (t) => {
                vehicleAnims.forEach(v => {
                    if (v.type === 1) v.obj.rotation.y = t * 0.7;
                    if (v.landed) { if (v.type === 1) v.obj.position.y = v.ground + Math.sin(t * 2 + v.node.id) * 0.04; return; }
                    const dy = v.obj.position.y - v.ground;
                    v.obj.position.y -= Math.max(0.035, dy * 0.065);
                    if (v.flame) { v.flame.visible = true; v.flame.scale.set(1, 0.8 + Math.sin(t * 35) * 0.25, 1); }
                    if (v.obj.position.y <= v.ground + 0.001) {
                        v.obj.position.y = v.ground; v.landed = true; if (v.flame) v.flame.visible = false;
                        if (window.spawnBurst) window.spawnBurst(v.node, v.hex);
                        playTone(170, 0.18, 'sine', 0.14);
                    }
                });
                blinkers.forEach((b, i) => { b.material.opacity = Math.sin(t * 4 + i) > 0 ? 1 : 0.15; });
                dishes.forEach(d => { d.rotation.y = t * 0.5; });
                runwayLights.forEach((l, i) => { l.material.opacity = 0.2 + 0.8 * Math.max(0, Math.sin(t * 4 - i * 0.45)); });
                towerLight.material.opacity = 1; towerLight.visible = Math.sin(t * 3) > -0.2;
                if (rk.phase === 'up') {
                    rk.vy += 0.0125; rocket.position.y += rk.vy; flame.visible = true; flame.scale.set(1, 1.3 + Math.sin(t * 30) * 0.25, 1); flameLight.intensity = 2;
                    if (rocket.position.y > 20) { rk.phase = 'away'; rocket.visible = false; flame.visible = false; flameLight.intensity = 0; }
                } else if (rk.phase === 'down') {
                    rocket.position.y -= Math.max(0.03, rocket.position.y * 0.045); flame.visible = true; flame.scale.set(0.7, 0.8 + Math.sin(t * 30) * 0.2, 0.7); flameLight.intensity = 1.2;
                    if (rocket.position.y <= 0) { rocket.position.y = 0; rk.phase = 'idle'; flame.visible = false; flameLight.intensity = 0; }
                }
            };

            // 2. GARIS SUMBU UTAMA I (X - CYAN) & Q (Z - AMBER) + GARIS DECISION BOUNDARY
            const axisMaterialI = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
            const axisGeoI = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(-4.3, 0.02, 0),
                new THREE.Vector3(4.3, 0.02, 0)
            ]);
            scene.add(new THREE.Line(axisGeoI, axisMaterialI));

            const axisMaterialQ = new THREE.LineBasicMaterial({ color: 0xf59e0b });
            const axisGeoQ = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0.02, -4.3),
                new THREE.Vector3(0, 0.02, 4.3)
            ]);
            scene.add(new THREE.Line(axisGeoQ, axisMaterialQ));

            // Label Sumbu Permanen (+I dan +Q)  Tanpa angka bit
            const labelPlusI = createTextSprite('+I (In-Phase)', '#38bdf8', 'rgba(7, 13, 26, 0.92)', 1.35);
            labelPlusI.position.set(4.9, 0.35, 0);
            scene.add(labelPlusI);

            const labelPlusQ = createTextSprite('+Q (Quadrature)', '#fbbf24', 'rgba(7, 13, 26, 0.92)', 1.45);
            labelPlusQ.position.set(0, 0.35, -4.85);
            scene.add(labelPlusQ);

            // Garis Putus-Putus Decision Boundary di x = -2, +2 dan z = -2, +2
            const dashMat = new THREE.LineDashedMaterial({
                color: 0xa78bfa,
                dashSize: 0.25,
                gapSize: 0.18
            });
            [-2, 2].forEach(offset => {
                const g1 = new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(offset, 0.015, -4.1),
                    new THREE.Vector3(offset, 0.015, 4.1)
                ]);
                const l1 = new THREE.Line(g1, dashMat);
                l1.computeLineDistances();
                scene.add(l1);

                const g2 = new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(-4.1, 0.015, offset),
                    new THREE.Vector3(4.1, 0.015, offset)
                ]);
                const l2 = new THREE.Line(g2, dashMat);
                l2.computeLineDistances();
                scene.add(l2);
            });

            // 3. DINDING PROYEKSI TRANSPARAN (BELAKANG I-t & SAMPING KIRI Q-t)
            const wallMat = new THREE.MeshBasicMaterial({
                color: 0x4c1d95,
                transparent: true,
                opacity: 0.22,
                side: THREE.DoubleSide
            });
            const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 5.4), wallMat);
            backWall.position.set(0, 2.7, -4.4);
            scene.add(backWall);

            const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 5.4), wallMat);
            leftWall.rotation.y = Math.PI / 2;
            leftWall.position.set(-4.4, 2.7, 0);
            scene.add(leftWall);

            // 4. BUAT 16 TITIK KONSTELASI INTERAKTIF + LABEL HOLOGRAFIK MODE PANITIA
            const padGeo = new THREE.CylinderGeometry(0.58, 0.64, 0.1, 6);
            const pmc = document.createElement('canvas'); pmc.width = pmc.height = 256;
            const pmg = pmc.getContext('2d'); pmg.fillStyle = '#000'; pmg.fillRect(0, 0, 256, 256);
            pmg.strokeStyle = '#fff'; pmg.lineWidth = 9; pmg.beginPath(); pmg.arc(128, 128, 82, 0, Math.PI * 2); pmg.stroke();
            pmg.fillStyle = '#fff'; pmg.font = 'bold 96px sans-serif'; pmg.textAlign = 'center'; pmg.textBaseline = 'middle'; pmg.fillText('H', 128, 136);
            const padEmissiveMap = new THREE.CanvasTexture(pmc);
            NODES_DATA.forEach(node => {
                const padMat = new THREE.MeshStandardMaterial({
                    color: 0x3f4756,
                    emissiveMap: padEmissiveMap,
                    emissive: 0x6d28d9,
                    emissiveIntensity: 0.35,
                    metalness: 0.4,
                    roughness: 0.3
                });
                const mesh = new THREE.Mesh(padGeo, padMat);
                mesh.position.set(node.x, 0.05, node.z);
                mesh.userData = { node };
                scene.add(mesh);
                nodeMeshes.push(mesh);

                // Label Kunci 4-Bit Melayang (Tersembunyi secara default)
                const bitSprite = createTextSprite(node.bits, '#fde047', 'rgba(15, 23, 42, 0.92)', 0.92);
                bitSprite.position.set(node.x, 0.62, node.z);
                bitSprite.visible = false;
                scene.add(bitSprite);
                holoSprites.push(bitSprite);
            });

            // Label Sumbu Gray Code (00, 01, 11, 10) untuk Mode Panitia
            I_LEVELS.forEach(lvl => {
                const sp = createTextSprite(lvl.bits, '#38bdf8', 'rgba(8, 47, 73, 0.95)', 0.95);
                sp.position.set(lvl.x, 0.35, 4.65);
                sp.visible = false;
                scene.add(sp);
                holoSprites.push(sp);
            });

            Q_LEVELS.forEach(lvl => {
                const sp = createTextSprite(lvl.bits, '#fbbf24', 'rgba(69, 26, 3, 0.95)', 0.95);
                sp.position.set(4.65, 0.35, lvl.z);
                sp.visible = false;
                scene.add(sp);
                holoSprites.push(sp);
            });

            // Group Dinamis untuk Token 3D, Tali Vektor, dan Gelombang Heliks
            activeTokensGroup = new THREE.Group();
            vectorGroup = new THREE.Group();
            waveGroup = new THREE.Group();
            scene.add(activeTokensGroup);
            scene.add(vectorGroup);
            scene.add(waveGroup);
        }

        /* =========================================================================
           5. RENDER TOKEN 3D, TALI VEKTOR & GELOMBANG HELIKS 3D + PROYEKSI DINDING
        ========================================================================= */
        function clearGroup(grp) {
            while (grp.children.length > 0) {
                const child = grp.children[0];
                grp.remove(child);
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                    else child.material.dispose();
                }
            }
        }

        let prevTokenKeys = new Set();   // penanda ksatria/kendaraan yang sudah mendarat
        let vehicleAnims = [];             // kendaraan yang sedang turun / melayang

        function buildVehicle(type, hex) {
            const g = new THREE.Group();
            const hull = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.3, roughness: 0.35 });
            const acc = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.55, roughness: 0.4 });
            const dark = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.6, roughness: 0.4 });
            let flame = null, h = 1;
            const m = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); g.add(o); return o; };
            const addFlame = (y, r, len) => {
                flame = new THREE.Mesh(new THREE.ConeGeometry(r, len, 10), new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
                flame.rotation.x = Math.PI; flame.position.y = y; flame.visible = false; g.add(flame);
            };
            if (type === 0) { // roket mini
                m(new THREE.CylinderGeometry(0.15, 0.15, 0.7, 16), hull, 0, 0.6, 0);
                m(new THREE.ConeGeometry(0.15, 0.4, 16), acc, 0, 1.15, 0);
                m(new THREE.CylinderGeometry(0.157, 0.157, 0.1, 16), acc, 0, 0.5, 0);
                m(new THREE.CylinderGeometry(0.1, 0.14, 0.14, 12), dark, 0, 0.18, 0);
                for (let k = 0; k < 4; k++) {
                    const a = k * Math.PI / 2, fin = m(new THREE.BoxGeometry(0.04, 0.3, 0.2), acc, Math.cos(a) * 0.19, 0.33, Math.sin(a) * 0.19); fin.rotation.y = -a;
                    m(new THREE.BoxGeometry(0.04, 0.14, 0.04), dark, Math.cos(a) * 0.21, 0.07, Math.sin(a) * 0.21);
                }
                addFlame(-0.29, 0.13, 0.8); h = 1.45;
            } else if (type === 1) { // UFO
                const saucer = m(new THREE.SphereGeometry(1, 24, 12), hull, 0, 0.14, 0); saucer.scale.set(0.5, 0.14, 0.5);
                const rim = m(new THREE.TorusGeometry(0.5, 0.03, 8, 32), acc, 0, 0.14, 0); rim.rotation.x = Math.PI / 2;
                m(new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.6, emissive: 0x0ea5e9, emissiveIntensity: 0.4 }), 0, 0.2, 0);
                for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; m(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfde68a }), Math.cos(a) * 0.4, 0.07, Math.sin(a) * 0.4); }
                m(new THREE.CylinderGeometry(0.12, 0.4, 0.52, 24, 1, true), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, -0.26, 0);
                h = 0.5;
            } else if (type === 2) { // kapsul
                m(new THREE.CylinderGeometry(0.12, 0.3, 0.5, 18), hull, 0, 0.5, 0);
                m(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 18), dark, 0, 0.22, 0);
                m(new THREE.CylinderGeometry(0.2, 0.22, 0.08, 18), acc, 0, 0.5, 0);
                m(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.8 }), 0, 0.6, 0.15);
                for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; m(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6), dark, Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3); }
                addFlame(-0.08, 0.17, 0.6); h = 0.85;
            } else { // pendarat bulan
                m(new THREE.BoxGeometry(0.5, 0.28, 0.5), new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.7, roughness: 0.35 }), 0, 0.45, 0);
                [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { m(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 6), dark, sx * 0.27, 0.2, sz * 0.27); m(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), dark, sx * 0.27, 0.01, sz * 0.27); });
                const dish = m(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide }), 0, 0.68, 0); dish.rotation.x = -0.7;
                m(new THREE.BoxGeometry(0.5, 0.02, 0.28), acc, -0.5, 0.5, 0); m(new THREE.BoxGeometry(0.5, 0.02, 0.28), acc, 0.5, 0.5, 0);
                addFlame(0.05, 0.14, 0.5); h = 0.85;
            }
            g.userData.h = h; g.userData.flame = flame;
            return g;
        }

        function setBoardTokens(tokenList) {
            const oldKeys = prevTokenKeys; prevTokenKeys = new Set(); vehicleAnims = [];
            clearGroup(activeTokensGroup);
            clearGroup(vectorGroup);

            const colorHexMap = {
                rose: 0xf43f5e,
                sky: 0x38bdf8,
                amber: 0xf59e0b,
                emerald: 0x2dd4bf
            };

            tokenList.forEach(item => {
                const hex = colorHexMap[item.color] || 0x38bdf8;
                const px = item.node.x + (item.offsetX || 0);
                const pz = item.node.z + (item.offsetZ || 0);

                // Silinder Satelit Fisik 3D (Puck)
                const vType = item.node.id % 4;
                const ground = vType === 1 ? 0.62 : 0.1;
                const key = item.node.id + ':' + item.color + ':' + (item.offsetX || 0);
                prevTokenKeys.add(key);
                const isNew = !oldKeys.has(key);
                const veh = buildVehicle(vType, hex);
                veh.position.set(px, isNew ? 9 : ground, pz);
                veh.userData.node = item.node;
                activeTokensGroup.add(veh);
                if (isNew) vehicleAnims.push({ obj: veh, ground, node: item.node, hex, type: vType, flame: veh.userData.flame, landed: false });

                // Cincin warna penanda ksatria #1/#2/#3 di landasan
                const accRing = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.53, 48), new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
                accRing.rotation.x = -Math.PI / 2; accRing.position.set(px, 0.125, pz); activeTokensGroup.add(accRing);

                if (item.label) {
                    const lbl = createTextSprite(item.label, '#ffffff', 'rgba(2, 6, 23, 0.88)', 0.78);
                    lbl.position.set(0, veh.userData.h + 0.45, 0);
                    veh.add(lbl);
                }

                // Tali Vektor 3D dari Pusat (0, 0.14, 0) ke Satelit (Panjang = Amplitudo, Sudut = Fase)
                const vecPoints = [
                    new THREE.Vector3(0, 0.14, 0),
                    new THREE.Vector3(px, 0.14, pz)
                ];
                const vecGeo = new THREE.BufferGeometry().setFromPoints(vecPoints);
                const vecMat = new THREE.LineBasicMaterial({ color: hex });
                vectorGroup.add(new THREE.Line(vecGeo, vecMat));
            });

            // Highlight pad yang aktif
            nodeMeshes.forEach(m => {
                const isUsed = tokenList.some(t => t.node.id === m.userData.node.id);
                m.material.emissive.setHex(isUsed ? 0x2dd4bf : 0x6d28d9);
                m.material.emissiveIntensity = isUsed ? 0.9 : 0.35;
            });
            constLines.forEach(l => {
                const on = tokenList.some(t => t.node.id === l.userData.a || t.node.id === l.userData.b);
                l.material.color.setHex(on ? 0xfde68a : 0xc4b5fd); l.material.opacity = on ? 0.95 : 0.4;
            });
        }

        function update3DWavePropagation() {
            clearGroup(waveGroup);
            if (!activeSignalNode) return;

            const iVal = activeSignalNode.iVal;
            const qVal = activeSignalNode.qVal;
            const segments = 95;
            const maxHeight = 5.2;

            const helixPts = [];
            const projIPts = []; // Proyeksi dinding belakang (X = I(t), Y = t, Z = -4.35)
            const projQPts = []; // Proyeksi dinding kiri (X = -4.35, Y = t, Z = Q(t))

            for (let k = 0; k <= segments; k++) {
                const frac = k / segments;
                const y = 0.28 + frac * maxHeight;
                const wt = frac * Math.PI * 5 - waveTime;

                // Rotasi fasor 3D pada bidang (I, Q) saat merambat sepanjang sumbu waktu Y
                const xt = iVal * Math.cos(wt) - qVal * Math.sin(wt);
                const zt = -(iVal * Math.sin(wt) + qVal * Math.cos(wt));

                helixPts.push(new THREE.Vector3(xt, y, zt));
                projIPts.push(new THREE.Vector3(xt, y, -4.35));
                projQPts.push(new THREE.Vector3(-4.35, y, zt));
            }

            // 1. Gelombang Heliks 3D Utama (Tube bercahaya)
            const curve = new THREE.CatmullRomCurve3(helixPts);
            const tubeGeo = new THREE.TubeGeometry(curve, 80, 0.065, 10, false);
            const tubeMat = new THREE.MeshBasicMaterial({ color: 0x99f6e4 });
            waveGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
            waveGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.22, 8, false), new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })));

            // 2. Proyeksi Gelombang pada Dinding I-t (Cyan)
            const projIGeo = new THREE.BufferGeometry().setFromPoints(projIPts);
            waveGroup.add(new THREE.Line(projIGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8 })));

            // 3. Proyeksi Gelombang pada Dinding Q-t (Amber)
            const projQGeo = new THREE.BufferGeometry().setFromPoints(projQPts);
            waveGroup.add(new THREE.Line(projQGeo, new THREE.LineBasicMaterial({ color: 0xf59e0b })));
        }

        function setActiveNodeTelemetry(node) {
            activeSignalNode = node;
            const iStr = node.iVal > 0 ? `+${node.iVal}` : `${node.iVal}`;
            const qStr = node.qVal > 0 ? `+${node.qVal}` : `${node.qVal}`;
            document.getElementById('readout-iq').textContent = `(${iStr}, ${qStr})`;
            document.getElementById('readout-amp').textContent = `${node.amp.toFixed(2)} V`;
            document.getElementById('readout-phase').textContent = `${node.phaseDeg.toFixed(1)}\u00B0`;
        }

        /* =========================================================================
           6. KAMERA PRESET, MODE PANITIA & MODAL BRIEFING
        ========================================================================= */
        function setCameraPreset(preset) {
            ['iso', 'top', 'wave'].forEach(p => {
                const btn = document.getElementById(`cam-${p}`);
                btn.className = p === preset
                    ? 'px-2.5 py-1 rounded-lg bg-fuchsia-400 text-slate-950 font-extrabold transition'
                    : 'px-2.5 py-1 rounded-lg text-slate-300 hover:text-white transition';
            });

            isCameraTransitioning = true;
            if (preset === 'iso') {
                cameraSasaranPos.set(6.8, 7.6, 8.6);
                cameraLookSasaran.set(0, 1.8, 0);
            } else if (preset === 'top') {
                cameraSasaranPos.set(0, 12.8, 0.01);
                cameraLookSasaran.set(0, 0, 0);
            } else if (preset === 'wave') {
                cameraSasaranPos.set(0, 3.2, 11.5);
                cameraLookSasaran.set(0, 2.4, 0);
            }
            playTone(620, 0.1, 'sine', 0.1);
        }

        function toggleModeratorMode() {
            moderatorMode = !moderatorMode;
            holoSprites.forEach(sp => { sp.visible = moderatorMode; });

            const btn = document.getElementById('btn-mod-mode');
            const icon = document.getElementById('mod-icon');
            const txt = document.getElementById('mod-text');

            if (moderatorMode) {
                btn.className = 'px-2.5 py-1.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 border border-amber-400 text-xs font-bold flex items-center gap-1.5 transition';
                icon.textContent = '\u{1F511}';
                txt.textContent = 'Sandi: TERBUKA';
            } else {
                btn.className = 'px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold flex items-center gap-1.5 transition';
                icon.textContent = '\u{1F511}';
                txt.textContent = 'Sandi Komandan';
            }
            playTone(moderatorMode ? 760 : 480, 0.12, 'triangle', 0.14);
        }

        function toggleTelemetryBody() {
            const body = document.getElementById('telemetry-body');
            const btn = document.getElementById('btn-toggle-telemetry');
            const hidden = body.classList.toggle('hidden');
            btn.textContent = hidden ? 'Tampilkan' : 'Sembunyikan';
        }

        function toggleBriefingModal(show) {
            const modal = document.getElementById('briefing-modal');
            modal.classList.toggle('hidden', !show);
            if (show) resizeWarmupCanvas();
        }

        function setWarmupDemo(type) {
            warmupMode = type;
            ['ASK', 'FSK', 'PSK', 'QPSK', 'QAM'].forEach(t => {
                const btn = document.getElementById(`wu-${t}`);
                btn.className = t === type
                    ? 'py-1.5 rounded-lg bg-fuchsia-400 text-slate-950 font-extrabold'
                    : 'py-1.5 rounded-lg bg-slate-800 text-slate-300 font-bold';
            });
            const info = {
                ASK: '<b>ASK:</b> Bit <b>1</b> = gelombang tinggi, Bit <b>0</b> = gelombang rendah.',
                FSK: '<b>FSK:</b> Bit <b>1</b> = frekuensi rapat (cepat), Bit <b>0</b> = frekuensi renggang (lambat).',
                PSK: '<b>PSK:</b> Perubahan bit membalikkan arah fase gelombang <b>180 deg</b>.',
                QPSK: '<b>QPSK:</b> Memakai 4 titik sudut untuk mengirim <b>2 bit sekaligus</b> per simbol.',
                QAM: '<b>16-QAM:</b> Menggabungkan amplitudo & fase pada 16 titik untuk mengirim <b>4 bit per simbol</b>!'
            };
            document.getElementById('warmup-desc').innerHTML = info[type];
            playTone(580, 0.1, 'sine', 0.12);
        }

        /* =========================================================================
           7. LOGIKA 4 MODE PERMAINAN INTERAKTIF
        ========================================================================= */
        function addScore(pts) {
            combo++;
            const bonus = Math.min(100, (combo - 1) * 25);
            score += pts + bonus;
            if (window.spawnBurst && activeSignalNode) window.spawnBurst(activeSignalNode, 0xfde68a);
            if (window.launchRocket) window.launchRocket();
            document.getElementById('hud-score').textContent = score;
            document.getElementById('hud-combo').textContent = `${combo}x`;
            playWinChime();
        }

        function resetCombo() {
            combo = 0;
            document.getElementById('hud-combo').textContent = '0x';
            if (window.spawnBurst && activeSignalNode) window.spawnBurst(activeSignalNode, 0xfb7185);
            playErrorBuzz();
        }

        function setFeedback(isOk, title, desc) {
            const fb = document.getElementById('mission-feedback');
            fb.classList.remove('hidden');
            fb.className = isOk
                ? 'mt-3 p-3 rounded-xl border border-emerald-400/50 bg-emerald-950/65 text-emerald-100 text-xs leading-relaxed'
                : 'mt-3 p-3 rounded-xl border border-rose-400/50 bg-rose-950/65 text-rose-100 text-xs leading-relaxed';
            fb.innerHTML = `<div class="font-extrabold text-sm mb-0.5 ${isOk ? 'text-emerald-300' : 'text-rose-300'}">${title}</div><div>${desc}</div>`;
        }

        function switchGameMode(mode) {
            currentMode = mode;
            ['modulator', 'demodulator', 'relay', 'noise'].forEach(m => {
                const tab = document.getElementById(`tab-${m}`);
                tab.className = m === mode
                    ? 'py-1.5 px-1 rounded-lg bg-fuchsia-400 text-slate-950 font-extrabold transition'
                    : 'py-1.5 px-1 rounded-lg text-slate-400 hover:text-white transition';
            });
            playTone(640, 0.1, 'sine', 0.12);
            newChallenge();
        }

        function setArcadeMenuOpen(isOpen) {
            const menu = document.getElementById('arcade-menu');
            const trigger = document.getElementById('arcade-menu-trigger');
            if (!menu || !trigger) return;
            menu.classList.toggle('hidden', !isOpen);
            trigger.setAttribute('aria-expanded', String(isOpen));
        }

        function toggleArcadeMenu() {
            const trigger = document.getElementById('arcade-menu-trigger');
            setArcadeMenuOpen(trigger?.getAttribute('aria-expanded') !== 'true');
        }

        function selectArcadeType(type) {
            if (!['qam', 'material1', 'material3'].includes(type)) return;
            arcadeType = type;
            const labels = { material1: 'Materi 1', qam: 'Materi 2', material3: 'Materi 3' };
            const selectedLabel = document.getElementById('arcade-selected-label');
            if (selectedLabel) selectedLabel.textContent = labels[type];
            document.querySelectorAll('[data-arcade-option]').forEach((option) => {
                const selected = option.dataset.arcadeOption === type;
                option.classList.toggle('is-selected', selected);
                option.setAttribute('aria-checked', String(selected));
            });
            setArcadeMenuOpen(false);
            document.body.classList.toggle('arcade-mode-qam', type === 'qam');
            document.body.classList.toggle('arcade-mode-alternate', type !== 'qam');
            document.getElementById('qam-game-controls').classList.toggle('hidden', type !== 'qam');
            document.getElementById('material1-game-controls').classList.toggle('hidden', type !== 'material1');
            document.getElementById('material3-game-controls').classList.toggle('hidden', type !== 'material3');
            if (type === 'material1') newModulationChallenge();
            if (type === 'material3') startRateGame();
            if (type === 'qam') newChallenge();
        }

        function selectModulationTab(type) {
            modulationType = type;
            ['PSK', 'ASK', 'FSK'].forEach((name) => {
                const tab = document.getElementById(`mod-tab-${name}`);
                tab.className = name === type
                    ? 'rounded-lg bg-fuchsia-400 px-2 py-2 text-slate-950'
                    : 'rounded-lg px-2 py-2 text-slate-300';
            });
            newModulationChallenge();
        }

        function newModulationChallenge() {
            modulationBits = Array.from({ length: 10 }, () => Math.random() < 0.5 ? '0' : '1').join('');
            modulationSlots = Array(10).fill(null);
            modulationSolved = false;
            const title = document.getElementById('mod-game-title');
            const body = document.getElementById('modulation-game-body');
            const feedback = document.getElementById('modulation-feedback');
            if (!body) return;
            if (title) title.textContent = `${modulationType}: Susun gelombang untuk 10 bit`;
            if (feedback) feedback.classList.add('hidden');
            renderModulationGame();
        }

        function waveOptions() {
            if (modulationType === 'ASK') return [{ key: '1', label: 'Amplitudo tinggi', detail: 'gelombang besar' }, { key: '0', label: 'Amplitudo rendah', detail: 'gelombang kecil' }];
            if (modulationType === 'FSK') return [{ key: '1', label: 'Frekuensi tinggi', detail: 'gelombang rapat' }, { key: '0', label: 'Frekuensi rendah', detail: 'gelombang renggang' }];
            return [{ key: '1', label: 'Fase 0 deg', detail: 'fase bit 1' }, { key: '0', label: 'Fase 180 deg', detail: 'fase bit 0' }];
        }

        function renderModulationGame() {
            const body = document.getElementById('modulation-game-body');
            const options = waveOptions();
            const wavePaths = modulationType === 'ASK'
                ? ['M2 17 C6 2 10 2 14 17 S22 32 26 17 S34 2 38 17 S46 32 50 17 S58 2 62 17', 'M2 17 C6 12 10 12 14 17 S22 22 26 17 S34 12 38 17 S46 22 50 17 S58 12 62 17']
                : modulationType === 'FSK'
                    ? ['M2 17 C4 4 6 4 8 17 S12 30 14 17 S18 4 20 17 S24 30 26 17 S30 4 32 17 S36 30 38 17 S42 4 44 17 S48 30 50 17 S54 4 56 17 S60 30 62 17', 'M2 17 C6 7 10 7 14 17 S22 27 26 17 S34 7 38 17 S46 27 50 17 S58 7 62 17']
                    : ['M2 17 C6 5 10 5 14 17 S22 29 26 17 S34 5 38 17 S46 29 50 17 S58 5 62 17', 'M2 17 C6 29 10 29 14 17 S22 5 26 17 S34 29 38 17 S46 5 50 17 S58 29 62 17'];
            const slotsMarkup = modulationSlots.map((value, i) => `<button type="button" data-wave-slot="${i}" onclick="removeWaveSlot(${i})" aria-label="Slot ${i + 1}: ${value === null ? 'kosong' : 'terisi, klik untuk mengosongkan'}" class="min-h-12 rounded-lg border ${value === null ? 'border-dashed border-slate-600 bg-slate-950 text-slate-500' : 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200'}"><span class="block text-[9px] text-slate-500">${i + 1}</span><b class="block text-[10px] leading-tight">${value === null ? 'Kosong' : 'Terisi'}</b></button>`).join('');
            const optionsMarkup = options.map(o => `<button type="button" draggable="true" data-wave="${o.key}" aria-label="Gelombang pilihan ${o.key}" onclick="addWaveChip('${o.key}')" class="flex min-h-20 items-center justify-center rounded-xl border border-fuchsia-400/30 bg-fuchsia-950/35 p-3 hover:bg-fuchsia-900/50"><svg viewBox="0 0 64 34" class="h-10 w-full"><path d="M1 17H63" stroke="#475569" stroke-dasharray="3 3"/><path d="${wavePaths[o.key === '1' ? 0 : 1]}" fill="none" stroke="#e879f9" stroke-width="2.5"/></svg></button>`).join('');
            body.innerHTML = `
                <div class="rounded-xl border border-sky-400/30 bg-slate-950 p-3 text-center">
                    <span class="block text-[10px] uppercase text-slate-400">Urutan bit</span>
                    <strong class="mt-1 block font-mono-code text-xl tracking-[.25em] text-sky-300">${modulationBits.split('').join(' ')}</strong>
                </div>
                <p class="text-[11px] text-slate-300">Pilih atau seret jenis gelombang ke setiap slot. Sumber boleh dipakai berulang; klik slot terisi untuk mengosongkannya.</p>
                <div class="grid grid-cols-5 gap-1.5">${slotsMarkup}</div>
                <div class="grid grid-cols-2 gap-2">${optionsMarkup}</div>
                <div class="grid grid-cols-2 gap-2"><button onclick="checkModulationAnswer()" class="rounded-xl bg-emerald-400 px-3 py-2 text-xs font-extrabold text-slate-950">Periksa Jawaban</button><button onclick="clearModulationSlots()" class="rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-white">Kosongkan Semua</button></div>`;
        }

        function clearModulationSlots() {
            modulationSlots = Array(10).fill(null);
            modulationSolved = false;
            renderModulationGame();
        }

        function addWaveChip(bit) {
            const index = modulationSlots.indexOf(null);
            if (index !== -1) placeWave(index, bit);
        }

        function placeWave(index, bit) {
            if (index < 0 || index >= modulationSlots.length) return;
            modulationSlots[index] = bit;
            renderModulationGame();
        }

        function removeWaveSlot(index) {
            if (index < 0 || index >= modulationSlots.length) return;
            modulationSlots[index] = null;
            renderModulationGame();
        }

        function checkModulationAnswer() {
            const feedback = document.getElementById('modulation-feedback');
            if (modulationSolved) return;
            if (modulationSlots.some(value => value === null)) {
                feedback.textContent = 'Isi semua 10 slot dulu.';
                feedback.className = 'mt-3 rounded-xl border border-amber-400/40 bg-amber-950/40 p-3 text-xs text-amber-200';
                return;
            }
            const correct = modulationSlots.join('') === modulationBits;
            feedback.innerHTML = correct ? 'Benar! Semua gelombang cocok dengan urutan bit.' : 'Belum tepat. Klik slot yang ingin diganti, lalu pilih atau seret gelombang lain.';
            feedback.className = `mt-3 rounded-xl border p-3 text-xs ${correct ? 'border-emerald-400/40 bg-emerald-950/40 text-emerald-200' : 'border-rose-400/40 bg-rose-950/40 text-rose-200'}`;
            feedback.classList.remove('hidden');
            if (correct) { modulationSolved = true; addScore(100); }
            else resetCombo();
        }

        function startRateGame() {
            rateQuestionIndex = 0;
            rateCorrectCount = 0;
            rateQuestionAnswered = false;
            renderRateQuestion();
        }

        function renderRateQuestion() {
            const body = document.getElementById('rate-game-body');
            if (!body) return;
            if (rateQuestionIndex >= RATE_QUESTIONS.length) {
                body.innerHTML = `<div class="py-4 text-center"><span class="text-xs font-bold uppercase tracking-widest text-amber-300">Kuis Selesai</span><h3 class="mt-2 text-2xl font-extrabold text-white">${rateCorrectCount} / ${RATE_QUESTIONS.length} benar</h3><p class="mt-2 text-sm text-slate-300">Kamu sudah menyelesaikan semua soal bit rate dan baud.</p><button onclick="startRateGame()" class="mt-4 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950">Ulangi 5 Soal</button></div>`;
                return;
            }

            const question = RATE_QUESTIONS[rateQuestionIndex];
            rateQuestionAnswered = false;
            const questionKind = question.kind === 'graph' ? 'Baca Grafik' : 'Soal Cerita';
            const graph = question.kind === 'graph' ? renderBitRateGraph(question.bits, question.duration) : '';
            body.innerHTML = `<div class="mb-3 flex items-center justify-between"><span class="text-[10px] font-bold uppercase tracking-wider text-amber-300">Soal ${rateQuestionIndex + 1} dari ${RATE_QUESTIONS.length} · ${questionKind}</span><span class="font-mono-code text-xs text-slate-400">Benar: ${rateCorrectCount}</span></div><label for="rate-answer" class="block text-sm font-semibold leading-relaxed text-slate-100">${question.prompt}</label>${graph}<div class="mt-3 flex gap-2"><input id="rate-answer" inputmode="numeric" autocomplete="off" class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white" placeholder="Jawaban dalam ${question.unit}"><button onclick="checkRateAnswer()" class="rounded-lg bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950">Periksa</button></div><div id="rate-feedback" aria-live="polite" class="mt-2 text-xs"></div>`;
        }

        function renderBitRateGraph(bits, duration) {
            const left = 36;
            const right = 564;
            const width = (right - left) / bits.length;
            let path = '';
            for (let i = 0; i < bits.length; i++) {
                const x1 = left + i * width;
                const x2 = left + (i + 1) * width;
                const y = bits[i] === '1' ? 42 : 82;
                path += `${i === 0 ? `M ${x1} ${y}` : `L ${x1} ${y}`} L ${x2} ${y} `;
                if (i < bits.length - 1) path += `L ${x2} ${bits[i + 1] === '1' ? 42 : 82} `;
            }
            const labels = bits.split('').map((bit, i) => `<text x="${left + (i + .5) * width}" y="${bit === '1' ? 34 : 103}" text-anchor="middle" fill="#d8b4fe" font-size="13" font-family="monospace">${bit}</text>`).join('');
            const ticks = Array.from({ length: bits.length + 1 }, (_, i) => {
                const x = left + i * width;
                return `<line x1="${x}" y1="20" x2="${x}" y2="112" stroke="#64748b" stroke-opacity=".5" stroke-dasharray="4 5"/>`;
            }).join('');
            return `<div class="mt-3 overflow-hidden rounded-xl border border-sky-400/25 bg-slate-950/90 p-2"><svg viewBox="0 0 600 140" class="block h-auto w-full" role="img" aria-label="Grafik gelombang kotak sepanjang ${duration} detik"><rect x="12" y="12" width="576" height="106" rx="10" fill="#08051b" stroke="#334155"/><line x1="${left}" y1="62" x2="${right}" y2="62" stroke="#475569" stroke-dasharray="4 5"/>${ticks}${labels}<path d="${path}" fill="none" stroke="#34d399" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><line x1="${left}" y1="122" x2="${right}" y2="122" stroke="#cbd5e1" stroke-width="2"/><path d="M ${right - 7} 118 L ${right} 122 L ${right - 7} 126" fill="none" stroke="#cbd5e1" stroke-width="2"/><text x="${left}" y="137" fill="#cbd5e1" font-size="11" font-family="monospace">0</text><text x="${right}" y="137" text-anchor="end" fill="#cbd5e1" font-size="11" font-family="monospace">${duration} s</text></svg></div>`;
        }

        function checkRateAnswer() {
            const input = document.getElementById('rate-answer');
            const feedback = document.getElementById('rate-feedback');
            if (!input || !feedback || rateQuestionAnswered) return;
            const question = RATE_QUESTIONS[rateQuestionIndex];
            const correct = Number(input.value) === question.answer;
            if (!correct) {
                feedback.textContent = 'Belum tepat. Periksa jumlah bit per simbol dan hitung kembali.';
                feedback.className = 'mt-2 text-xs text-rose-300';
                resetCombo();
                return;
            }
            rateQuestionAnswered = true;
            rateCorrectCount++;
            addScore(100);
            feedback.innerHTML = `Benar! ${question.explanation}<button onclick="nextRateQuestion()" class="mt-3 block rounded-lg bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950">${rateQuestionIndex === RATE_QUESTIONS.length - 1 ? 'Lihat Hasil' : 'Soal Berikutnya'}</button>`;
            feedback.className = 'mt-2 text-xs leading-relaxed text-emerald-300';
        }

        function nextRateQuestion() {
            if (!rateQuestionAnswered) return;
            rateQuestionIndex++;
            renderRateQuestion();
        }

        function randomNode(excludeId = -1) {
            const pool = NODES_DATA.filter(n => n.id !== excludeId);
            return pool[Math.floor(Math.random() * pool.length)];
        }

        function newChallenge() {
            if (window.landRocket) window.landRocket();
            challengeSolved = false;
            baudBonusAnswered = false;
            awgnState = null;
            document.getElementById('mission-feedback').classList.add('hidden');
            const titleEl = document.getElementById('mode-title');
            const bodyEl = document.getElementById('mission-body');

            if (currentMode === 'modulator') {
                targetNode = randomNode(targetNode?.id);
                setBoardTokens([]);
                document.getElementById('readout-rate').textContent = '1 Baud = 4 bps';
                titleEl.textContent = 'Misi 1: Pemancar (Bit \u2192 Posisi Satelit)';

                bodyEl.innerHTML = `
                    <p class="text-xs text-slate-300">
                        Klik titik yang tepat pada <b>peta konstelasi</b> untuk menjatuhkan satelit dan memancarkan gelombang simbol ini:
                    </p>
                    <div class="bg-slate-950 border-2 border-sky-500/40 rounded-2xl p-3.5 text-center">
                        <span class="text-[10px] font-mono-code uppercase text-slate-400 block">Sasaran Simbol 4-Bit</span>
                        <div class="font-mono-code text-4xl font-extrabold tracking-[0.2em] mt-1">
                            <span class="text-sky-400">${targetNode.iBits}</span><span class="text-amber-400">${targetNode.qBits}</span>
                        </div>
                        <span class="text-[10px] text-slate-400 mt-1.5 block font-mono-code">Urutan: 00 -> 01 -> 11 -> 10 ([I][I][Q][Q])</span>
                    </div>
                `;

            } else if (currentMode === 'demodulator') {
                targetNode = randomNode(targetNode?.id);
                demodBits = ['0', '0', '0', '0'];
                setActiveNodeTelemetry(targetNode);
                setBoardTokens([{ node: targetNode, label: '#1', color: 'amber' }]);
                document.getElementById('readout-rate').textContent = '1 Baud = 4 bps';
                titleEl.textContent = 'Misi 2: Penerima (Posisi Satelit \u2192 Bit)';

                bodyEl.innerHTML = `
                    <p class="text-xs text-slate-300">
                        Satelit menyala ditaruh pada peta konstelasi. Terjemahkan lokasinya menjadi kode <b>4-bit</b>:
                    </p>
                    <div class="grid grid-cols-4 gap-2">
                        ${[0, 1, 2, 3].map(idx => `
                            <button onclick="toggleDemodBit(${idx})" id="demod-bit-${idx}"
                                class="font-mono-code py-2.5 rounded-xl bg-slate-950 border-2 ${idx < 2 ? 'border-sky-500/50 text-sky-300' : 'border-amber-500/50 text-amber-300'} text-2xl font-extrabold flex flex-col items-center">
                                <span>0</span>
                                <span class="text-[9px] font-normal text-slate-400">${idx < 2 ? 'I' : 'Q'}</span>
                            </button>
                        `).join('')}
                    </div>
                    <button onclick="checkDemodulatorAnswer()" class="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs sm:text-sm transition">
                         Verifikasi Kode 4-Bit
                    </button>
                `;

            } else if (currentMode === 'relay') {
                const shuffled = [...NODES_DATA].sort(() => Math.random() - 0.5);
                relaySequence = [shuffled[0], shuffled[1], shuffled[2]];
                placedRelayNodes = [];
                document.getElementById('readout-rate').textContent = '3 Baud = 12 bps';
                titleEl.textContent = 'Misi 3: Estafet 12-Bit (3 Satelit)';

                const subTabs = `
                    <div class="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px] font-bold">
                        <button onclick="switchRelaySub('tx')" class="py-1.5 rounded-lg ${relaySubMode === 'tx' ? 'bg-emerald-500 text-slate-950 font-extrabold' : 'text-slate-400'}">
                            A. Pasang 3 Satelit (Tx)
                        </button>
                        <button onclick="switchRelaySub('rx')" class="py-1.5 rounded-lg ${relaySubMode === 'rx' ? 'bg-emerald-500 text-slate-950 font-extrabold' : 'text-slate-400'}">
                            B. Baca 3 Satelit (Rx)
                        </button>
                    </div>
                `;

                if (relaySubMode === 'tx') {
                    setBoardTokens([]);
                    bodyEl.innerHTML = `
                        ${subTabs}
                        <p class="text-xs text-slate-300">Klik 3 titik berurutan pada peta konstelasi untuk memasang satelit <b>#1, #2, #3</b>:</p>
                        <div class="bg-slate-950 border border-emerald-500/40 rounded-xl p-2.5 text-center font-mono-code text-xs sm:text-sm font-extrabold flex justify-center gap-1.5">
                            <span class="px-2 py-1 rounded bg-rose-500/20 text-rose-300">#1:${relaySequence[0].bits}</span>
                            <span class="px-2 py-1 rounded bg-sky-500/20 text-sky-300">#2:${relaySequence[1].bits}</span>
                            <span class="px-2 py-1 rounded bg-amber-500/20 text-amber-300">#3:${relaySequence[2].bits}</span>
                        </div>
                        <div class="flex items-center justify-between text-xs">
                            <span>Terpasang: <b id="relay-count" class="font-mono-code text-emerald-400">0 / 3</b></span>
                            <button onclick="undoRelayPlacement()" class="text-amber-300 hover:underline font-bold"> Cabut Terakhir</button>
                        </div>
                        <button onclick="checkRelayTxAnswer()" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm transition">
                             Pancarkan Paket 12-Bit ke Mars
                        </button>
                        <div id="baud-quiz-slot" class="hidden"></div>
                    `;
                } else {
                    const colors = ['rose', 'sky', 'amber'];
                    setActiveNodeTelemetry(relaySequence[0]);
                    setBoardTokens(relaySequence.map((n, i) => ({ node: n, label: `#${i + 1}`, color: colors[i] })));

                    bodyEl.innerHTML = `
                        ${subTabs}
                        <p class="text-xs text-slate-300">Baca posisi satelit <span class="text-rose-400 font-bold">#1</span> &rarr; <span class="text-sky-400 font-bold">#2</span> &rarr; <span class="text-amber-400 font-bold">#3</span> pada peta konstelasi, lalu ketik 12 bit-nya:</p>
                        <input id="relay-rx-input" type="text" maxlength="14" placeholder="1011 0100 1110"
                            oninput="this.value = (this.value.replace(/[^01]/g,'').slice(0,12).match(/.{1,4}/g)||[]).join(' ')"
                            class="w-full font-mono-code text-center text-base font-extrabold tracking-widest bg-slate-950 border-2 border-emerald-500/40 focus:border-emerald-400 focus:outline-none rounded-xl py-2.5 px-3 text-white" />
                        <button onclick="checkRelayRxAnswer()" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm transition">
                             Verifikasi 12-Bit
                        </button>
                        <div id="baud-quiz-slot" class="hidden"></div>
                    `;
                }

            } else if (currentMode === 'noise') {
                const trueNode = randomNode();
                const neighbors = NODES_DATA.filter(n =>
                    (Math.abs(n.row - trueNode.row) === 1 && n.col === trueNode.col) ||
                    (Math.abs(n.col - trueNode.col) === 1 && n.row === trueNode.row)
                );
                const neighborNode = neighbors[Math.floor(Math.random() * neighbors.length)];
                const dX = (neighborNode.x - trueNode.x) * 0.34;
                const dZ = (neighborNode.z - trueNode.z) * 0.34;

                awgnState = { trueNode, neighborNode, step: 1 };
                setActiveNodeTelemetry(trueNode);
                setBoardTokens([{ node: trueNode, label: '', color: 'rose', offsetX: dX, offsetZ: dZ }]);

                const decoy = NODES_DATA.find(n => n.bits !== trueNode.bits && n.bits !== neighborNode.bits);
                const opts = [trueNode, neighborNode, decoy].sort(() => Math.random() - 0.5);

                titleEl.textContent = 'Misi 4: Badai Kosmik (Derau AWGN)';
                bodyEl.innerHTML = `
                    <div class="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                         Satelit sinyal bergeser mendekati garis putus-putus (<i>decision boundary</i>), tapi <b>belum melewatinya</b>.
                    </div>
                    <div>
                        <span class="text-xs font-bold text-slate-200 block mb-1.5">1. Kode 4-bit apa yang tetap dibaca Receiver?</span>
                        <div class="grid grid-cols-3 gap-2">
                            ${opts.map(o => `
                                <button onclick="checkNoiseStep1('${o.bits}', this)" class="noise-choice font-mono-code py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 font-extrabold text-sm text-white">
                                    ${o.bits}
                                </button>
                            `).join('')}
                        </div>
                    </div>
                    <div id="noise-step2" class="hidden pt-2 border-t border-slate-800 space-y-1.5">
                        <span class="text-xs font-bold text-amber-300 block">2. Jika satelit melewati garis batas ke tetangganya (<b>${neighborNode.bits}</b>), berapa bit yang rusak?</span>
                        <div class="grid grid-cols-3 gap-1.5 font-mono-code text-xs">
                            <button onclick="checkNoiseStep2(1, this)" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-bold text-emerald-300">1 Bit Saja</button>
                            <button onclick="checkNoiseStep2(2, this)" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-bold">2 Bit</button>
                            <button onclick="checkNoiseStep2(4, this)" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-bold">4 Bit</button>
                        </div>
                    </div>
                `;
            }
        }

        function switchRelaySub(sub) {
            relaySubMode = sub;
            newChallenge();
        }

        function handle3DNodeClick(node) {
            setActiveNodeTelemetry(node);

            if (currentMode === 'modulator') {
                if (challengeSolved) {
                    setBoardTokens([{ node, label: '', color: 'sky' }]);
                    playTone(560, 0.12);
                    return;
                }
                challengeSolved = true;
                if (node.bits === targetNode.bits) {
                    setBoardTokens([{ node, label: '', color: 'emerald' }]);
                    addScore(100);
                    setFeedback(true, ` Tepat Sasaran! Simbol ${targetNode.bits} Benar!`, `Kolom I=<b>${targetNode.iBits}</b> & Baris Q=<b>${targetNode.qBits}</b>. Lihat gelombang spiral 3D di atas papan!`);
                } else {
                    setBoardTokens([
                        { node, label: '', color: 'rose' },
                        { node: targetNode, label: '', color: 'emerald' }
                    ]);
                    resetCombo();
                    setFeedback(false, `Melenceng! Kamu memilih ${node.bits}`, `Sasaran <b>${targetNode.bits}</b> berada pada I=<b>${targetNode.iBits}</b> dan Q=<b>${targetNode.qBits}</b> (ditandai satelit hijau).`);
                }

            } else if (currentMode === 'relay' && relaySubMode === 'tx') {
                if (challengeSolved || placedRelayNodes.length >= 3) return;
                placedRelayNodes.push(node);
                const colors = ['rose', 'sky', 'amber'];
                setBoardTokens(placedRelayNodes.map((n, i) => ({ node: n, label: `#${i + 1}`, color: colors[i] })));
                document.getElementById('relay-count').textContent = `${placedRelayNodes.length} / 3`;
                playTone(500 + placedRelayNodes.length * 90, 0.12);

            } else {
                // Inspeksi gelombang 3D bebas saat tidak sedang menjawab Mode 1/3A
                playTone(540 + node.quad * 60, 0.12);
            }
        }

        function toggleDemodBit(idx) {
            if (challengeSolved) return;
            demodBits[idx] = demodBits[idx] === '1' ? '0' : '1';
            const btn = document.getElementById(`demod-bit-${idx}`);
            if (btn) btn.querySelector('span:first-child').textContent = demodBits[idx];
            playTone(500 + idx * 50, 0.08);
        }

        function checkDemodulatorAnswer() {
            if (challengeSolved) return;
            challengeSolved = true;
            const guess = demodBits.join('');
            if (guess === targetNode.bits) {
                addScore(100);
                setFeedback(true, ` Benar! Kode Simbol adalah ${targetNode.bits}`, `Gabungan I=<b>${targetNode.iBits}</b> dan Q=<b>${targetNode.qBits}</b> menghasilkan <b>${targetNode.bits}</b>.`);
            } else {
                resetCombo();
                setFeedback(false, ` Jawabanmu ${guess} Belum Tepat`, `Posisi satelit pada I=<b>${targetNode.iBits}</b> dan Q=<b>${targetNode.qBits}</b> menghasilkan kode <b>${targetNode.bits}</b>.`);
            }
        }

        function undoRelayPlacement() {
            if (challengeSolved || placedRelayNodes.length === 0) return;
            placedRelayNodes.pop();
            const colors = ['rose', 'sky', 'amber'];
            setBoardTokens(placedRelayNodes.map((n, i) => ({ node: n, label: `#${i + 1}`, color: colors[i] })));
            document.getElementById('relay-count').textContent = `${placedRelayNodes.length} / 3`;
            playTone(400, 0.1);
        }

        function checkRelayTxAnswer() {
            if (challengeSolved || placedRelayNodes.length < 3) return;
            challengeSolved = true;
            const ok = placedRelayNodes.every((n, idx) => n.bits === relaySequence[idx].bits);
            if (ok) {
                addScore(180);
                setFeedback(true, ' Transmisi 12-Bit Berhasil!', `Ketiga satelit <b>${relaySequence.map(n => n.bits).join('  ')}</b> terpasang sesuai urutan!`);
                showBaudBonus();
            } else {
                resetCombo();
                setFeedback(false, ' Urutan / Posisi Satelit Salah', `Seharusnya: <b>${relaySequence.map(n => n.bits).join('  ')}</b>.`);
            }
        }

        function checkRelayRxAnswer() {
            if (challengeSolved) return;
            const val = (document.getElementById('relay-rx-input')?.value || '').replace(/[^01]/g, '');
            if (val.length < 12) return;
            challengeSolved = true;
            const expected = relaySequence.map(n => n.bits).join('');
            if (val === expected) {
                addScore(200);
                setFeedback(true, ' Demodulasi 12-Bit Sempurna!', `Paket <b>${relaySequence.map(n => n.bits).join(' ')}</b> berhasil diterjemahkan!`);
                showBaudBonus();
            } else {
                resetCombo();
                setFeedback(false, ' Terjadi Bit Error', `Paket yang benar adalah <b>${relaySequence.map(n => n.bits).join(' ')}</b>.`);
            }
        }

        function showBaudBonus() {
            const slot = document.getElementById('baud-quiz-slot');
            if (!slot) return;
            slot.classList.remove('hidden');
            slot.innerHTML = `
                <div class="p-2.5 rounded-xl bg-amber-950/50 border border-amber-400/40 space-y-1.5 mt-2">
                    <div class="text-[11px] font-extrabold text-amber-300"> Bonus: Jika 3 satelit ini dikirim dalam 1 detik, berapa Baud & Bit Rate-nya?</div>
                    <div class="grid grid-cols-2 gap-1.5 font-mono-code text-[11px]">
                        <button onclick="answerBaudBonus(true, this)" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-bold">3 Baud & 12 bps</button>
                        <button onclick="answerBaudBonus(false, this)" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-bold">12 Baud & 3 bps</button>
                    </div>
                </div>
            `;
        }

        function answerBaudBonus(correct, btn) {
            if (baudBonusAnswered) return;
            baudBonusAnswered = true;
            if (correct) {
                btn.classList.add('border-emerald-400', 'text-emerald-300');
                addScore(100);
                setFeedback(true, ' +100 Poin Bonus!', '<b>3 simbol/detik = 3 Baud</b>, dan karena 1 simbol = 4 bit, maka <b>Bit Rate = 12 bps</b>!');
            } else {
                btn.classList.add('border-rose-400', 'text-rose-300');
                resetCombo();
                setFeedback(false, ' Ingat Rumusnya!', '<b>Baud</b> = jumlah simbol/detik (3 Baud). <b>Bit Rate</b> = 3 &times; 4 = 12 bps.');
            }
        }

        function checkNoiseStep1(bits, btn) {
            if (!awgnState || awgnState.step !== 1 || challengeSolved) return;
            awgnState.step = 2;
            document.querySelectorAll('.noise-choice').forEach(b => b.disabled = true);

            if (bits === awgnState.trueNode.bits) {
                btn.classList.add('border-emerald-400', 'bg-emerald-950/60', 'text-emerald-300');
                playTone(680, 0.12);
                document.getElementById('noise-step2').classList.remove('hidden');
            } else {
                challengeSolved = true;
                btn.classList.add('border-rose-400', 'bg-rose-950/60', 'text-rose-300');
                resetCombo();
                setFeedback(false, ` Terkecoh Noise!`, `Satelit  belum melewati garis batas putus-putus, sehingga tetap dibaca sebagai <b>${awgnState.trueNode.bits}</b>.`);
            }
        }

        function checkNoiseStep2(diff, btn) {
            if (!awgnState || awgnState.step !== 2 || challengeSolved) return;
            challengeSolved = true;
            if (diff === 1) {
                btn.classList.add('border-emerald-400', 'bg-emerald-950/60');
                addScore(150);
                setFeedback(true, ' Keunggulan Gray Code Terbukti!', `Pergeseran antara <b>${awgnState.trueNode.bits}</b> dan tetangganya <b>${awgnState.neighborNode.bits}</b> hanya merusak <b>1 bit saja</b>!`);
            } else {
                btn.classList.add('border-rose-400', 'bg-rose-950/60');
                resetCombo();
                setFeedback(false, ' Hampir Tepat!', `Karena Gray Code, dua kotak yang bertetangga hanya berbeda <b>1 bit</b>.`);
            }
        }

        /* =========================================================================
           8. RAYCASTING KLIK 3D & RENDER LOOP
        ========================================================================= */
        let pointerDownPos = { x: 0, y: 0 };

        function onPointerDown(e) {
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            pointerDownPos = { x: clientX, y: clientY };
        }

        function onPointerUp(e) {
            const clientX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
            const clientY = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
            // Pastikan user melakukan klik (bukan menyeret kamera 3D)
            if (Math.hypot(clientX - pointerDownPos.x, clientY - pointerDownPos.y) > 8) return;

            mouse.x = (clientX / window.innerWidth) * 2 - 1;
            mouse.y = -(clientY / window.innerHeight) * 2 + 1;

            raycaster.setFromCamera(mouse, camera);
            const intersects = raycaster.intersectObjects(nodeMeshes);
            let clickedNode = intersects.length ? intersects[0].object.userData.node : null;
            if (!clickedNode) {
                const vh = raycaster.intersectObjects(activeTokensGroup.children, true)[0];
                let o = vh && vh.object; while (o && !(o.userData && o.userData.node)) o = o.parent;
                if (o) clickedNode = o.userData.node;
            }
            if (clickedNode) handle3DNodeClick(clickedNode);
        }

        function resizeWarmupCanvas() {
            const c = document.getElementById('warmupCanvas');
            if (c && c.parentElement) {
                const rect = c.parentElement.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                    c.width = rect.width;
                    c.height = rect.height;
                }
            }
        }

        function drawWarmupCanvas() {
            const modal = document.getElementById('briefing-modal');
            const c = document.getElementById('warmupCanvas');
            if (!c || !modal || modal.classList.contains('hidden')) return;
            const ctx = c.getContext('2d');
            const w = c.width, h = c.height;
            ctx.clearRect(0, 0, w, h);

            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            for (let x = 0; x < w; x++) {
                const t = x / w;
                const firstHalf = t < 0.5;
                let y = h / 2;
                if (warmupMode === 'ASK') {
                    y = h / 2 - Math.sin(t * Math.PI * 12 - waveTime) * (firstHalf ? h * 0.36 : h * 0.1);
                } else if (warmupMode === 'FSK') {
                    y = h / 2 - Math.sin(t * Math.PI * (firstHalf ? 18 : 6) - waveTime) * (h * 0.32);
                } else if (warmupMode === 'PSK') {
                    y = h / 2 - Math.sin(t * Math.PI * 10 + (firstHalf ? 0 : Math.PI) - waveTime) * (h * 0.32);
                } else if (warmupMode === 'QPSK') {
                    y = h / 2 - Math.sin(t * Math.PI * 10 + (firstHalf ? 0.78 : 2.35) - waveTime) * (h * 0.32);
                } else {
                    y = h / 2 - Math.sin(t * Math.PI * 10 + (firstHalf ? 0.4 : 2.5) - waveTime) * (firstHalf ? h * 0.38 : h * 0.17);
                }
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }

        function animate() {
            requestAnimationFrame(animate);
            waveTime += 0.055;
            if (window.spaceTick) window.spaceTick(waveTime);
            if (window.padTick) window.padTick(waveTime);

            if (arcadeType !== 'qam') {
                const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                if (!reducedMotion) {
                    spaceCamera.position.x = Math.sin(waveTime * .06) * 1.7;
                    spaceCamera.position.y = Math.cos(waveTime * .045) * .9;
                    spaceCamera.lookAt(Math.sin(waveTime * .035) * 1.5, 0, -60);
                    spacePlanet.rotation.y = waveTime * .012;
                    spaceRing.rotation.z = waveTime * .004;
                    spaceMoon.position.x = 28 + Math.sin(waveTime * .04) * 3;
                    spaceAsteroids.rotation.y = waveTime * .006;
                }
                renderer.render(spaceScene, spaceCamera);
                drawWarmupCanvas();
                return;
            }

            // Smooth camera preset transition
            if (isCameraTransitioning) {
                camera.position.lerp(cameraSasaranPos, 0.08);
                controls.target.lerp(cameraLookSasaran, 0.08);
                if (camera.position.distanceTo(cameraSasaranPos) < 0.05) {
                    isCameraTransitioning = false;
                }
            }

            controls.update();
            update3DWavePropagation();
            drawWarmupCanvas();
            renderer.render(scene, camera);
        }

        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            spaceCamera.aspect = window.innerWidth / window.innerHeight;
            spaceCamera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
            resizeWarmupCanvas();
        });

        window.onload = function () {
            initThreeScene();
            resizeWarmupCanvas();
            switchGameMode('modulator');

            const domEl = renderer.domElement;
            domEl.addEventListener('pointerdown', onPointerDown);
            domEl.addEventListener('pointerup', onPointerUp);

            animate();
        };

        // App.html menggunakan inline handlers agar markup materi/game tetap mudah
        // dibaca. Karena file ini dimuat sebagai ES module oleh Vite, fungsi tidak
        // lagi otomatis menjadi properti window. Expose hanya API UI yang memang
        // dipakai markup, sehingga semua tombol kembali bekerja di production build.
        function switchLearningMaterial(material) {
            document.querySelectorAll('[data-learning-material]').forEach((panel) => {
                panel.classList.toggle('hidden', panel.dataset.learningMaterial !== material);
            });
            document.querySelectorAll('[data-material-tab]').forEach((tab) => {
                const active = tab.dataset.materialTab === material;
                tab.classList.toggle('bg-fuchsia-400', active);
                tab.classList.toggle('text-slate-950', active);
                tab.classList.toggle('text-slate-300', !active);
                tab.classList.toggle('bg-slate-800', !active);
            });
        }
        Object.assign(window, {
            enterGame,
            openLearning,
            backToHome,
            switchLearningMaterial,
            selectArcadeType,
            toggleArcadeMenu,
            closeArcadeMenu: () => setArcadeMenuOpen(false),
            selectModulationTab,
            newModulationChallenge,
            addWaveChip,
            clearModulationSlots,
            placeWave,
            removeWaveSlot,
            checkModulationAnswer,
            startRateGame,
            checkRateAnswer,
            nextRateQuestion,
            toggleAudio,
            toggleBriefingModal,
            toggleModeratorMode,
            toggleTelemetryBody,
            switchGameMode,
            switchRelaySub,
            setWarmupDemo,
            newChallenge,
            toggleDemodBit,
            checkDemodulatorAnswer,
            undoRelayPlacement,
            checkRelayTxAnswer,
            checkRelayRxAnswer,
            answerBaudBonus,
            checkNoiseStep1,
            checkNoiseStep2,
            setCameraPreset
        });

export {};










