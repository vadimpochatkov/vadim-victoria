// ============================================================
//  ВАДИМ И ВИКТОРИЯ — СВАДЕБНОЕ ПРИГЛАШЕНИЕ
//  1. Музыка
//  2. Открытие приглашения
//  3. Плавная прокрутка экранов (мышь, тачпад, тач, клавиатура)
//  4. Навигация по экранам и анимации появления
//  5. Обратный отсчёт до 24 июля 2027, 16:00
//  6. Лепестки на обложке
// ============================================================
(function () {
    'use strict';

    var $ = function (selector, root) {
        return (root || document).querySelector(selector);
    };

    var toArray = function (list) {
        return Array.prototype.slice.call(list);
    };

    var splash = $('#splash');
    var enterBtn = $('#enterBtn');
    var mainContent = $('#mainContent');
    var music = $('#bgMusic');
    var soundToggle = $('#soundToggle');

    var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    var reduceMotion = motionQuery.matches;

    var scroller = null;
    var panels = [];
    var dots = [];
    var activeIndex = -1;
    var countdownId = null;
    var opened = false;

    // Браузер не должен сам восстанавливать позицию прокрутки при обновлении
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }

    // ------------------------------------------------------------
    // 1. МУЗЫКА
    //    Музыка включается сразу после нажатия «Открыть приглашение»,
    //    плавно набирает громкость и ставится на паузу, когда вкладка
    //    уходит в фон.
    // ------------------------------------------------------------
    var MUSIC_VOLUME = 0.55;
    var MUSIC_START_VOLUME = 0.25;
    var fadeTimer = 0;

    function paintSoundUI(isPlaying) {
        soundToggle.classList.toggle('is-playing', isPlaying);
        soundToggle.setAttribute('aria-pressed', String(isPlaying));
        soundToggle.setAttribute('aria-label', isPlaying ? 'Выключить музыку' : 'Включить музыку');
    }

    function fadeTo(target) {
        window.clearInterval(fadeTimer);
        fadeTimer = window.setInterval(function () {
            var gap = target - music.volume;
            if (Math.abs(gap) < 0.02) {
                music.volume = target;
                window.clearInterval(fadeTimer);
                fadeTimer = 0;
                return;
            }
            music.volume = Math.max(0, Math.min(1, music.volume + gap * 0.22));
        }, 40);
    }

    // Если браузер всё-таки заблокировал автозапуск — включаем
    // при первом же касании или нажатии клавиши
    var retryArmed = false;

    function retryMusicOnGesture() {
        if (retryArmed) return;
        retryArmed = true;

        var retry = function () {
            retryArmed = false;
            document.removeEventListener('pointerdown', retry, true);
            document.removeEventListener('touchstart', retry, true);
            document.removeEventListener('keydown', retry, true);
            if (music.paused) {
                playMusic();
            }
        };

        document.addEventListener('pointerdown', retry, true);
        document.addEventListener('touchstart', retry, true);
        document.addEventListener('keydown', retry, true);
    }

    function playMusic() {
        // Начинаем не с нуля, чтобы звук был слышен сразу, и плавно
        // поднимаем до рабочей громкости
        music.volume = MUSIC_START_VOLUME;

        var attempt = music.play();

        if (attempt && typeof attempt.then === 'function') {
            attempt
                .then(function () {
                    paintSoundUI(true);
                    fadeTo(MUSIC_VOLUME);
                })
                .catch(function () {
                    paintSoundUI(false);
                    retryMusicOnGesture();
                });
        } else {
            paintSoundUI(true);
            fadeTo(MUSIC_VOLUME);
        }
    }

    function toggleMusic() {
        if (music.paused) {
            playMusic();
        } else {
            window.clearInterval(fadeTimer);
            fadeTimer = 0;
            music.pause();
            paintSoundUI(false);
        }
    }

    music.addEventListener('play', function () { paintSoundUI(true); });
    music.addEventListener('pause', function () { paintSoundUI(false); });
    soundToggle.addEventListener('click', toggleMusic);

    // Вкладка ушла в фон — не мешаем и бережём батарею
    var resumeAfterTab = false;
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            resumeAfterTab = !music.paused;
            if (resumeAfterTab) music.pause();
            return;
        }

        if (resumeAfterTab) {
            resumeAfterTab = false;
            playMusic();
        }
    });

    // ------------------------------------------------------------
    // 2. ОТКРЫТИЕ ПРИГЛАШЕНИЯ
    // ------------------------------------------------------------
    function openInvitation() {
        if (opened) return;
        opened = true;

        // Клик по кнопке — это действие пользователя, поэтому браузер
        // разрешает запуск звука именно здесь
        playMusic();

        mainContent.hidden = false;
        soundToggle.hidden = false;
        document.body.classList.add('is-open');

        initScroller();
        startCountdown();

        splash.classList.add('is-hidden');
        window.setTimeout(function () {
            splash.hidden = true;
        }, 1100);
    }

    enterBtn.addEventListener('click', openInvitation);

    // ------------------------------------------------------------
    // 3. ПЛАВНАЯ ПРОКРУТКА
    //    Тач и трекпад на мобильных работают нативно (с инерцией),
    //    а для колеса мыши прокрутка сглаживается через rAF,
    //    чтобы экраны не «перещёлкивались».
    // ------------------------------------------------------------
    var wheelTarget = 0;
    var wheelFrame = 0;
    var wheelLastTime = 0;
    var snapMode = false;

    function detectSnap() {
        if (!scroller) return;
        var value = window.getComputedStyle(scroller).scrollSnapType || 'none';
        snapMode = value.indexOf('none') === -1;
    }

    function maxScroll() {
        if (!scroller) return 0;
        return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    }

    function panelTop(panel) {
        return panel.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    }

    function currentTop() {
        return scroller ? scroller.scrollTop : 0;
    }

    function stopSmoothScroll() {
        if (wheelFrame) {
            window.cancelAnimationFrame(wheelFrame);
        }
        wheelFrame = 0;
        wheelLastTime = 0;
    }

    function scrollToTop(top, smooth) {
        if (!scroller) return;

        var limit = maxScroll();
        top = Math.max(0, Math.min(limit, Math.round(top)));

        if (smooth && !reduceMotion && typeof scroller.scrollTo === 'function') {
            stopSmoothScroll();
            scroller.scrollTo({ top: top, behavior: 'smooth' });
        } else {
            scroller.scrollTop = top;
        }

        // Синхронизируем цель, чтобы следующее колесо не «дёрнуло» позицию
        wheelTarget = top;
    }

    function stepSmoothScroll(now) {
        var elapsed = wheelLastTime ? Math.min(now - wheelLastTime, 64) : 16.7;
        wheelLastTime = now;

        // Доля пути за кадр: не зависит от частоты обновления экрана
        var ease = 1 - Math.pow(1 - 0.17, elapsed / 16.7);
        var gap = wheelTarget - scroller.scrollTop;

        if (Math.abs(gap) < 0.5) {
            scroller.scrollTop = wheelTarget;
            wheelFrame = 0;
            wheelLastTime = 0;
            return;
        }

        scroller.scrollTop += gap * ease;
        wheelFrame = window.requestAnimationFrame(stepSmoothScroll);
    }

    function onWheel(event) {
        if (!scroller || mainContent.hidden) return;
        if (reduceMotion || event.ctrlKey) return;
        // В режиме CSS-снапа прокрутку отдаём браузеру: в Chrome снап
        // применяется и к программным изменениям scrollTop, поэтому
        // покадровая анимация «отскакивала» бы назад.
        if (snapMode) return;
        // Горизонтальные жесты трекпада не перехватываем
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

        var delta = event.deltaY;
        if (event.deltaMode === 1) {
            delta *= 16; // строки
        } else if (event.deltaMode === 2) {
            delta *= scroller.clientHeight; // страницы
        }
        if (!delta) return;

        event.preventDefault();

        if (!wheelFrame) {
            wheelTarget = scroller.scrollTop;
        }

        wheelTarget = Math.max(0, Math.min(maxScroll(), wheelTarget + delta));

        if (!wheelFrame) {
            wheelLastTime = 0;
            wheelFrame = window.requestAnimationFrame(stepSmoothScroll);
        }
    }

    function bindWheel() {
        // Слушаем на window: колесо работает и над точками навигации,
        // и над кнопкой звука, а не только строго над контентом.
        window.addEventListener('wheel', onWheel, { passive: false });
        // Пользователь взял управление пальцем — отдаём прокрутку системе
        scroller.addEventListener('touchstart', stopSmoothScroll, { passive: true });
        scroller.addEventListener('pointerdown', stopSmoothScroll, { passive: true });
    }

    function bindKeyboard() {
        window.addEventListener('keydown', function (event) {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
            if (!scroller || mainContent.hidden) return;

            var target = event.target;
            if (target && target.closest && target.closest('input, textarea, select, button, a')) return;

            var step = scroller.clientHeight * 0.9;
            var handled = true;

            switch (event.key) {
                case 'ArrowDown':
                case 'PageDown':
                    scrollToTop(currentTop() + step, true);
                    break;
                case 'ArrowUp':
                case 'PageUp':
                    scrollToTop(currentTop() - step, true);
                    break;
                case ' ':
                    scrollToTop(currentTop() + (event.shiftKey ? -step : step), true);
                    break;
                case 'Home':
                    scrollToTop(0, true);
                    break;
                case 'End':
                    scrollToTop(maxScroll(), true);
                    break;
                default:
                    handled = false;
            }

            if (handled) event.preventDefault();
        });
    }

    // ------------------------------------------------------------
    // 4. НАВИГАЦИЯ ПО ЭКРАНАМ И АНИМАЦИИ
    // ------------------------------------------------------------
    function setActive(index) {
        if (index === activeIndex) return;
        activeIndex = index;

        dots.forEach(function (dot, dotIndex) {
            var isActive = dotIndex === index;
            dot.classList.toggle('is-active', isActive);
            if (isActive) {
                dot.setAttribute('aria-current', 'true');
            } else {
                dot.removeAttribute('aria-current');
            }
        });
    }

    function buildNav() {
        var nav = $('#pageNav');
        if (!nav) return;

        panels.forEach(function (panel, index) {
            var dot = document.createElement('button');
            var slideNumber = index + 1;

            dot.type = 'button';
            dot.className = 'page-nav-dot';
            dot.setAttribute('aria-label', panel.getAttribute('data-title') || ('Экран ' + slideNumber));

            dot.addEventListener('click', function () {
                scrollToTop(panelTop(panel), true);
            });

            nav.appendChild(dot);
            dots.push(dot);
        });

        setActive(0);
    }

    function bindScrollNext() {
        toArray(document.querySelectorAll('[data-scroll-next]')).forEach(function (button) {
            button.addEventListener('click', function () {
                var index = panels.indexOf(button.closest('.panel'));
                var next = panels[Math.min(panels.length - 1, index + 1)] || panels[1];
                if (next) scrollToTop(panelTop(next), true);
            });
        });
    }

    function bindObservers() {
        if (!('IntersectionObserver' in window)) {
            panels.forEach(function (panel) { panel.classList.add('in-view'); });
            return;
        }

        // Активная точка: экран, который сейчас в центре внимания
        var activeObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var index = panels.indexOf(entry.target);
                if (index > -1) setActive(index);
            });
        }, {
            root: scroller,
            threshold: 0,
            rootMargin: '-45% 0px -45% 0px'
        });

        panels.forEach(function (panel) {
            activeObserver.observe(panel);
        });

        // Появление контента начинаем, когда экран входа уже растворяется,
        // чтобы анимация не проиграла «под шторкой».
        window.setTimeout(function () {
            if (!('IntersectionObserver' in window)) return;

            var revealObserver = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add('in-view');
                    revealObserver.unobserve(entry.target);
                });
            }, {
                root: scroller,
                threshold: 0,
                rootMargin: '0px 0px -12% 0px'
            });

            panels.forEach(function (panel) {
                revealObserver.observe(panel);
            });
        }, reduceMotion ? 0 : 650);
    }

    function initScroller() {
        scroller = $('#scroller');
        if (!scroller) return;

        panels = toArray(scroller.querySelectorAll('.panel'));

        buildNav();
        bindWheel();
        bindKeyboard();
        bindScrollNext();
        bindObservers();
        initCoverPetals();

        detectSnap();
        window.addEventListener('resize', detectSnap);
        window.addEventListener('orientationchange', detectSnap);

        scroller.scrollTop = 0;
        wheelTarget = 0;
    }

    // ------------------------------------------------------------
    // 5. ОБРАТНЫЙ ОТСЧЁТ
    //    Дата свадьбы: 24 июля 2027, 16:00 по Москве
    // ------------------------------------------------------------
    function startCountdown() {
        if (countdownId) return;

        // 24 июля 2027, 16:00 по Москве (UTC+3) — одинаково для гостей
        // из любого часового пояса
        var target = Date.parse('2027-07-24T16:00:00+03:00');
        if (isNaN(target)) {
            target = new Date(2027, 6, 24, 16, 0, 0).getTime();
        }
        var box = $('#countdown');
        if (!box) return;

        var fields = {
            days: $('#days'),
            hours: $('#hours'),
            minutes: $('#minutes'),
            seconds: $('#seconds')
        };

        function pad(value) {
            return String(value).padStart(2, '0');
        }

        function tick() {
            var diff = target - Date.now();

            if (diff <= 0) {
                window.clearInterval(countdownId);
                countdownId = null;
                box.innerHTML = '<p class="countdown-done">Сегодня тот самый день ✨</p>';
                return;
            }

            fields.days.textContent = pad(Math.floor(diff / 86400000));
            fields.hours.textContent = pad(Math.floor(diff / 3600000) % 24);
            fields.minutes.textContent = pad(Math.floor(diff / 60000) % 60);
            fields.seconds.textContent = pad(Math.floor(diff / 1000) % 60);
        }

        tick();
        countdownId = window.setInterval(tick, 1000);
    }

    // ------------------------------------------------------------
    // 6. ЛЕПЕСТКИ НА ОБЛОЖКЕ
    //    Лёгкие SVG-лепестки падают поверх обложки: анимируются
    //    только transform и opacity, поэтому дешево для телефона.
    // ------------------------------------------------------------
    var PETAL_PATH = 'M12 2.2c4.2 4.3 7 8.3 7 12a7 7 0 0 1-14 0c0-3.7 2.8-7.7 7-12Z';
    var PETAL_COLORS = ['#FFFDF9', '#F7EBD6', '#EBD9B4', '#F2E2C4'];

    function petalCount(min, max) {
        return Math.max(min, Math.min(max, Math.round(window.innerWidth / 60)));
    }

    // calm = true — у гостя включено «уменьшение движения»: лепестки остаются,
    // но падают очень медленно, без покачивания и почти прозрачные
    function createPetals(container, count, calm) {
        if (!container || !count) return;

        var fragment = document.createDocumentFragment();

        for (var i = 0; i < count; i++) {
            var size = 9 + Math.random() * 13;
            var duration = calm ? 32 + Math.random() * 16 : 11 + Math.random() * 9;
            var sway = 2.6 + Math.random() * 2.4;
            var opacity = calm ? 0.22 + Math.random() * 0.2 : 0.3 + Math.random() * 0.45;

            var petal = document.createElement('span');
            petal.className = calm ? 'petal petal--calm' : 'petal';
            petal.style.left = (Math.random() * 100).toFixed(2) + '%';
            petal.style.setProperty('--petal-y', (Math.random() * 100).toFixed(1) + '%');
            petal.style.width = size.toFixed(1) + 'px';
            petal.style.height = (size * 1.2).toFixed(1) + 'px';
            petal.style.animationDuration = duration.toFixed(2) + 's';
            petal.style.setProperty('--fall-duration', duration.toFixed(2) + 's');
            petal.style.animationDelay = (-Math.random() * duration).toFixed(2) + 's';
            petal.style.setProperty('--drift', (-70 + Math.random() * 140).toFixed(0) + 'px');
            petal.style.setProperty('--spin', (120 + Math.random() * 300).toFixed(0) + 'deg');
            petal.style.setProperty('--petal-opacity', opacity.toFixed(2));

            var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.animationDuration = sway.toFixed(2) + 's';
            svg.style.animationDelay = (-Math.random() * sway).toFixed(2) + 's';

            var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', PETAL_PATH);
            path.setAttribute('fill', PETAL_COLORS[i % PETAL_COLORS.length]);

            svg.appendChild(path);
            petal.appendChild(svg);
            fragment.appendChild(petal);
        }

        container.appendChild(fragment);
    }

    // Лепестки на экране входа — видны сразу, ещё до нажатия кнопки
    function initSplashPetals() {
        createPetals($('#splashPetals'), petalCount(14, 24), reduceMotion);
    }

    // Лепестки на самой обложке — продолжают падать после открытия
    function initCoverPetals() {
        var container = $('#coverPetals');
        if (!container) return;

        createPetals(container, petalCount(10, 18), reduceMotion);

        if (!('IntersectionObserver' in window)) return;

        // Обложка ушла из вида — останавливаем анимацию, чтобы не жечь батарею
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                container.classList.toggle('is-paused', !entry.isIntersecting);
            });
        }, { root: scroller, threshold: 0 });

        observer.observe(container);
    }

    initSplashPetals();
})();
