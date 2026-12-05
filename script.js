// Фреймворк: React 18 (CDN + Babel standalone). Обрано через компонентну архітектуру,
// декларативний рендер через чистий JavaScript (useState, map) та зручне керування похідним станом.

const API_URL = 'https://api.frankfurter.dev/v1/latest?from=USD&to=EUR,PLN,GBP,JPY';

// Точка входу: монтуємо головний компонент App у контейнер #root
const rootElement = document.getElementById('app');
const root = ReactDOM.createRoot(rootElement);
root.render(<App />);

// ==========================================
// ГОЛОВНИЙ КОМПОНЕНТ ЗАСТОСУНКУ (КРОК 3)
// ==========================================
function App() {
    const [rates, setRates] = React.useState({
        USD: 1
    });
    const [rateInfo, setRateInfo] = React.useState({
        base: '—',
        date: '—'
    });
    const [isLoading, setIsLoading] = React.useState(false);
    const [errorMessage, setErrorMessage] = React.useState('');
    const [history, setHistory] = React.useState([]);
    const [dbErrorMessage, setDbErrorMessage] = React.useState('');
    const [currentPath, setCurrentPath] = React.useState(() => {
        return window.location.hash.slice(1) || '/';
    });

    async function loadExchangeRates() {
        setErrorMessage('');
        setIsLoading(true);

        try {
            const response = await fetch(API_URL);

            if (!response.ok) {
                if (response.status === 422) {
                    throw new Error('Перевірте код валюти');
                }
                throw new Error(`Помилка HTTP: ${response.status}`);
            }

            const data = await response.json();

            const updatedRates = {
                [data.base]: 1,
                ...data.rates
            };

            setRates(updatedRates);
            setRateInfo({
                base: data.base,
                date: data.date
            });
        } catch (error) {
            if (error.message === 'Перевірте код валюти') {
                setErrorMessage(error.message);
            } else {
                setErrorMessage('Не вдалося завантажити курси валют. Перевірте підключення до інтернету.');
            }
            setRates({});
            setRateInfo({ base: '—', date: '—' });
            console.error('Деталі помилки завантаження курсів:', error);
        } finally {
            setIsLoading(false);
        }
    }

    // Завантаження курсів валют та ініціалізація історії з IndexedDB при першому рендері
    React.useEffect(() => {
        loadExchangeRates();

        async function initHistory() {
            try {
                setDbErrorMessage('');
                await migrateFromLocalStorage();
                const recentItems = await loadRecentHistoryFromDB();
                setHistory(recentItems);
            } catch (error) {
                console.error('Помилка відкриття IndexedDB:', error);
                setDbErrorMessage(
                    'Локальна база даних IndexedDB недоступна (можливо, увімкнено приватний режим). Історія не зберігатиметься.'
                );
            }
        }

        initHistory();
    }, []);

    // Зберігає нову конвертацію в IndexedDB та оновлює список на екрані з бази
    async function handleAddHistory(newRecord) {
        try {
            setDbErrorMessage('');
            await addItem(newRecord);
            const recentItems = await loadRecentHistoryFromDB();
            setHistory(recentItems);
        } catch (error) {
            console.error('Помилка запису в IndexedDB:', error);
            setDbErrorMessage('Не вдалося зберегти конвертацію в локальну базу даних IndexedDB.');
        }
    }

    // Програмна навігація: оновлює hash у адресному рядку та стан поточного шляху
    function navigate(path) {
        window.location.hash = path;
        setCurrentPath(path);
    }

    // Перехоплює кліки по всіх внутрішніх посиланнях із атрибутом data-link
    React.useEffect(() => {
        function handleLinkClick(event) {
            const link = event.target.closest('a[data-link]');
            if (!link) {
                return;
            }

            event.preventDefault();
            const rawHref = link.getAttribute('href') || '#/';
            const targetPath = rawHref.startsWith('#') ? rawHref.slice(1) : rawHref;
            navigate(targetPath || '/');
        }

        document.addEventListener('click', handleLinkClick);

        return () => {
            document.removeEventListener('click', handleLinkClick);
        };
    }, []);

    // Відстежує зміну hash у адресному рядку (кнопки браузера «Назад» / «Вперед» та ручне введення URL)
    React.useEffect(() => {
        function handleHashChange() {
            const updatedPath = window.location.hash.slice(1) || '/';
            setCurrentPath(updatedPath);
        }

        window.addEventListener('hashchange', handleHashChange);

        return () => {
            window.removeEventListener('hashchange', handleHashChange);
        };
    }, []);

const matched = matchRoute(currentPath);

    let pageContent = null;
    if (matched) {
        pageContent = matched.view({
            rates: rates,
            rateInfo: rateInfo,
            isLoading: isLoading,
            errorMessage: errorMessage,
            onRefresh: loadExchangeRates,
            onConvert: handleAddHistory,
            history: history,
            dbErrorMessage: dbErrorMessage,
            params: matched.params
        });
    } else {
        pageContent = (
            <section>
                <h2>404 — Сторінку не знайдено</h2>
                <p>Запитаний маршрут не існує.</p>
                <a href="#/" data-link>На головну</a>
            </section>
        );
    }

    return pageContent;
}

function ConverterForm({ rates, onConvert }) {
    const [amount, setAmount] = React.useState('');
    const [fromUnit, setFromUnit] = React.useState('USD');
    const [toUnit, setToUnit] = React.useState('EUR');

    // Похідне значення: перераховується автоматично під час кожного рендеру без окремої кнопки
    const numericAmount = Number(amount);
    let resultText = 'Результат: —';
    let convertedValue = null;

    if (amount !== '' && numericAmount > 0 && rates[fromUnit] && rates[toUnit]) {
        convertedValue = calculateConversion(numericAmount, fromUnit, toUnit, rates);
        resultText = `Результат: ${numericAmount} ${fromUnit} = ${convertedValue.toFixed(2)} ${toUnit}`;
    }

    // Валідація суми в реальному часі під час введення
    function handleAmountChange(event) {
        const inputElement = event.target;
        const value = inputElement.value;

        if (value !== '' && Number(value) <= 0) {
            inputElement.setCustomValidity('Сума має бути додатною');
        } else {
            inputElement.setCustomValidity('');
        }

        setAmount(value);
    }

    function handleSwapUnits() {
        const previousFrom = fromUnit;
        setFromUnit(toUnit);
        setToUnit(previousFrom);
    }

    // { id: number, from: string, to: string, amount: number, result: number, timestamp: number }
    function handleSubmit(event) {
        event.preventDefault();

        if (convertedValue === null) {
            return;
        }

    const now = Date.now();

        const newRecord = {
            from: fromUnit,
            to: toUnit,
            amount: numericAmount,
            result: Number(convertedValue.toFixed(2)),
            timestamp: now
        };

        onConvert(newRecord);
        setAmount('');
    }


    return (
        <section>
            <h2>Форма введення значення й одиниць</h2>
            <form id="converter-form" onSubmit={handleSubmit}>
                <label htmlFor="amount-input">Введіть значення:</label>
                <input
                    type="number"
                    id="amount-input"
                    name="amount"
                    placeholder="Наприклад, 100"
                    required
                    min="0.01"
                    step="any"
                    value={amount}
                    onChange={handleAmountChange}
                />

                <div className="converter-row">
                    <div className="field-wrapper">
                        <label htmlFor="from-select">З (валюта):</label>
                        <select
                            id="from-select"
                            name="from"
                            value={fromUnit}
                            onChange={(event) => setFromUnit(event.target.value)}
                        >
                            <option value="USD">Долар США (USD)</option>
                            <option value="EUR">Євро (EUR)</option>
                            <option value="PLN">Польський злотий (PLN)</option>
                            <option value="GBP">Фунт стерлінгів (GBP)</option>
                            <option value="JPY">Єна (JPY)</option>
                        </select>
                    </div>

                    <button type="button" className="btn-swap" onClick={handleSwapUnits}>
                        ⇄
                    </button>

                    <div className="field-wrapper">
                        <label htmlFor="to-select">В (валюта):</label>
                        <select
                            id="to-select"
                            name="to"
                            value={toUnit}
                            onChange={(event) => setToUnit(event.target.value)}
                        >
                            <option value="EUR">Євро (EUR)</option>
                            <option value="USD">Долар США (USD)</option>
                            <option value="PLN">Польський злотий (PLN)</option>
                            <option value="GBP">Фунт стерлінгів (GBP)</option>
                            <option value="JPY">Єна (JPY)</option>
                        </select>
                    </div>
                </div>

                <p id="conversion-result">{resultText}</p>
                <button type="submit">Конвертувати</button>
            </form>
        </section>
    );
}

function HistoryList({ history, dbErrorMessage }) {
    let errorBlock = null;
    if (dbErrorMessage) {
        errorBlock = <p role="alert">{dbErrorMessage}</p>;
    }

    return (
        <section>
            <h2>Історія конвертацій</h2>
            {errorBlock}
            <ul id="history-list">
                {history.map((record) => (
                <li key={record.id} data-result={record.result}>
                    <a href={'#/history/' + record.id} data-link>
                        {record.amount} {record.from} = {record.result} {record.to}
                    </a>
                </li>
                ))}
            </ul>
        </section>
    );
}

// Компонент міні-графіка історії конвертацій на Canvas API (Варіант №6)
function HistoryChart({ history }) {
    const canvasRef = React.useRef(null);
    const [replayCount, setReplayCount] = React.useState(0);

React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) {
            return;
        }

        const ctx = canvas.getContext('2d');
        let progress = 0;
        let animationFrameId = null;

        function animate() {
            progress = progress + 0.03;
            if (progress > 1) {
                progress = 1;
            }

            drawHistoryChart(ctx, canvas.width, canvas.height, history, progress);

            if (progress < 1) {
                animationFrameId = requestAnimationFrame(animate);
            }
        }

        animationFrameId = requestAnimationFrame(animate);

        return () => {
            if (animationFrameId !== null) {
                cancelAnimationFrame(animationFrameId);
            }
        };
    }, [history, replayCount]);

    function handleReplay() {
        setReplayCount((prevCount) => prevCount + 1);
    }

    return (
        <div className="chart-wrapper">
            <h3>Динаміка останніх результатів</h3>
            <canvas ref={canvasRef} id="history-chart" width="500" height="180">
                Ваш браузер не підтримує елемент Canvas.
            </canvas>
            <div>
                <button
                    type="button"
                    className="chart-replay-btn"
                    onClick={handleReplay}
                    disabled={history.length === 0}
                >
                    Повторити анімацію
                </button>
            </div>
        </div>
    );
}

// Компонент перегляду деталей однієї операції конвертації за її id
function HistoryDetail({ recordId, history, dbErrorMessage }) {
    if (dbErrorMessage) {
        return (
            <section>
                <h2>Деталі операції</h2>
                <p role="alert">{dbErrorMessage}</p>
                <a href="#/history" data-link>← Повернутися до історії</a>
            </section>
        );
    }

    const numericId = Number(recordId);
    const record = history.find((item) => item.id === numericId);

    if (!record) {
        return (
            <section>
                <h2>Операцію №{recordId} не знайдено</h2>
                <p>Можливо, запис було видалено або такого ідентифікатора не існує.</p>
                <a href="#/history" data-link>← Повернутися до історії</a>
            </section>
        );
    }

    const formattedDate = new Date(record.timestamp).toLocaleString('uk-UA');

    return (
        <section>
            <h2>Деталі операції #{record.id}</h2>
            <ul>
                <li><strong>Вихідна валюта (from):</strong> {record.from}</li>
                <li><strong>Цільова валюта (to):</strong> {record.to}</li>
                <li><strong>Сума (amount):</strong> {record.amount} {record.from}</li>
                <li><strong>Результат (result):</strong> {record.result} {record.to}</li>
                <li><strong>Дата та час (timestamp):</strong> {formattedDate}</li>
            </ul>
            <a href="#/history" data-link>← Повернутися до історії</a>
        </section>
    );
}

function RatesList({ rates, rateInfo, isLoading, errorMessage, onRefresh }) {
    const rateItems = Object.entries(rates).map(([currency, rate]) => ({
        id: currency,
        currency: currency,
        rate: rate
    }));

    return (
        <section>
            <h2>Актуальні курси валют</h2>
            <p id="rates-info">
                Базова валюта: {rateInfo.base} | Дата курсу ЄЦБ: {rateInfo.date}
            </p>
            {isLoading && <p id="loading-status">Завантаження курсів валют...</p>}
            {errorMessage !== '' && <p id="error-message">{errorMessage}</p>}
            <p id="rates-count">Усього валют у списку: {rateItems.length}</p>
            <button type="button" id="refresh-btn" onClick={onRefresh} disabled={isLoading}>
                Оновити курси
            </button>
            <ul id="rates-list">
                {rateItems.map((item) => {
                    let itemClass = '';
                    if (item.rate > 10) {
                        itemClass = 'big-rate';
                    }

                    return (
                        <li key={item.id} data-rate={item.rate} className={itemClass}>
                            {item.currency}: {item.rate}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

// ==========================================
// ДОПОМІЖНІ ФУНКЦІЇ
// ==========================================

const STORAGE_KEY = 'currencyConverterHistory';
const DB_NAME = 'CurrencyConverterDB';
const DB_VERSION = 1;
const STORE_NAME = 'history';

function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, {
                    keyPath: 'id',
                    autoIncrement: true
                });
            }
        };

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

// Додає новий запис (якщо не вказано id) або оновлює наявний запис у IndexedDB
async function addItem(item) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.put(item);

        let savedId = null;
        request.onsuccess = () => {
            savedId = request.result;
        };

        tx.oncomplete = () => {
            resolve(savedId);
        };

        tx.onerror = () => {
            reject(tx.error);
        };
    });
}

// Зчитує всі записи історії конвертацій із IndexedDB
async function getAllItems() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

// Видаляє запис із IndexedDB за його унікальним ключем id
async function deleteItem(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(id);

        tx.oncomplete = () => {
            resolve();
        };

        tx.onerror = () => {
            reject(tx.error);
        };
    });
}


const MIGRATION_FLAG_KEY = 'currencyConverterMigrated';

// Одноразово переносить накопичені дані з localStorage у IndexedDB при першому запуску
async function migrateFromLocalStorage() {
    const isAlreadyMigrated = localStorage.getItem(MIGRATION_FLAG_KEY) === 'true';
    if (isAlreadyMigrated) {
        return;
    }

    const existingItems = await getAllItems();
    const legacyItems = loadFromLocalStorage();

    if (existingItems.length === 0 && legacyItems.length > 0) {
        for (const item of legacyItems) {
            const recordWithoutId = {
                from: item.from,
                to: item.to,
                amount: item.amount,
                result: item.result,
                timestamp: item.timestamp || Date.now()
            };
            await addItem(recordWithoutId);
        }
    }

    localStorage.setItem(MIGRATION_FLAG_KEY, 'true');
}

// Завантажує історію з IndexedDB, сортує за часом (нові зверху) і повертає останні 10 записів
async function loadRecentHistoryFromDB() {
    const allItems = await getAllItems();
    const sortedItems = [...allItems].sort((a, b) => b.timestamp - a.timestamp);
    return sortedItems.slice(0, 10);
}

// Будує лінійний графік результатів конвертацій на Canvas за реальними даними історії
function drawHistoryChart(ctx, width, height, items, progress = 1) {
    ctx.clearRect(0, 0, width, height);

    if (!items || items.length === 0) {
        ctx.fillStyle = '#666666';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Немає даних для побудови графіка', width / 2, height / 2);
        return;
    }

    const orderedItems = [...items].reverse();
    const paddingLeft = 45;
    const paddingRight = 35;
    const paddingTop = 28;
    const paddingBottom = 28;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;

    // Малюємо базові координатні осі
    ctx.strokeStyle = '#cccccc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, height - paddingBottom);
    ctx.lineTo(width - paddingRight, height - paddingBottom);
    ctx.stroke();

    const values = orderedItems.map((item) => item.result);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const valueRange = maxVal - minVal;

    // Обчислюємо координати (x, y) для кожного запису
    const points = orderedItems.map((item, index) => {
        let x = paddingLeft + plotWidth / 2;
        if (orderedItems.length > 1) {
            x = paddingLeft + (index / (orderedItems.length - 1)) * plotWidth;
        }

        let normalizedY = 0.5;
        if (valueRange > 0) {
            normalizedY = (item.result - minVal) / valueRange;
        }

        const y = height - paddingBottom - normalizedY * plotHeight;
        return { x, y, record: item };
    });

    // Малюємо ламану лінію пропорційно поточному прогресу анімації
    if (points.length > 1) {
        const totalSegments = points.length - 1;
        const currentPosition = progress * totalSegments;
        const fullSegments = Math.floor(currentPosition);
        const segmentRemainder = currentPosition - fullSegments;

        ctx.strokeStyle = '#2f7d32';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);

        for (let i = 1; i <= fullSegments && i < points.length; i++) {
            ctx.lineTo(points[i].x, points[i].y);
        }

        if (fullSegments < totalSegments) {
            const startPoint = points[fullSegments];
            const endPoint = points[fullSegments + 1];
            const partialX = startPoint.x + (endPoint.x - startPoint.x) * segmentRemainder;
            const partialY = startPoint.y + (endPoint.y - startPoint.y) * segmentRemainder;
            ctx.lineTo(partialX, partialY);
        }

        ctx.stroke();
    }

    // Малюємо точки та підписи для тих вузлів, до яких уже дійшла лінія
    points.forEach((point, index) => {
        let pointThreshold = 0;
        if (points.length > 1) {
            pointThreshold = index / (points.length - 1);
        }

        if (progress >= pointThreshold) {
            ctx.fillStyle = '#1b5e20';
            ctx.beginPath();
            ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#222222';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            const label = `${point.record.result} ${point.record.to}`;
            ctx.fillText(label, point.x, point.y - 10);
        }
    });
}


// View 1: Головна сторінка — вибір типу, форма конвертації та таблиця курсів валют ('/')
function renderConverterView(context) {
    return (
        <React.Fragment>
            <section>
                <h2>Виберіть тип конвертації</h2>
                <form action="#">
                    <input type="radio" id="type-currency" name="conversion-type" value="currency" defaultChecked />
                    <label htmlFor="type-currency">Валюта</label>

                    <input type="radio" id="type-length" name="conversion-type" value="length" />
                    <label htmlFor="type-length">Довжина</label>

                    <input type="radio" id="type-weight" name="conversion-type" value="weight" />
                    <label htmlFor="type-weight">Вага</label>
                </form>
            </section>

            <ConverterForm rates={context.rates} onConvert={context.onConvert} />
            <RatesList
                rates={context.rates}
                rateInfo={context.rateInfo}
                isLoading={context.isLoading}
                errorMessage={context.errorMessage}
                onRefresh={context.onRefresh}
            />
        </React.Fragment>
    );
}
// View 2: Сторінка історії — список операцій з IndexedDB та Canvas-графік ('/history')
function renderHistoryView(context) {
    return (
        <React.Fragment>
            <HistoryList history={context.history} dbErrorMessage={context.dbErrorMessage} />
            <HistoryChart history={context.history} />
        </React.Fragment>
    );
}

// View 3: Сторінка деталей однієї операції за її ключем id ('/history/:id')
function renderHistoryDetailView(context) {
    return (
        <HistoryDetail
            recordId={context.params.id}
            history={context.history}
            dbErrorMessage={context.dbErrorMessage}
        />
    );
}

// Таблиця маршрутів SPA для конвертера валют (Варіант №6):
// '/' — головна форма конвертації та курси валют
// '/history' — список останніх конвертацій з IndexedDB та Canvas-графік
// '/history/:id' — сторінка деталей конкретної операції за її ідентифікатором
const routes = [
    { path: '/', view: renderConverterView },
    { path: '/history', view: renderHistoryView },
    { path: '/history/:id', view: renderHistoryDetailView }
];


// Зіставляє поточний шлях із таблицею маршрутів і витягує динамічні параметри (наприклад, :id)
function matchRoute(path) {
    const pathParts = path.split('/').filter(Boolean);

    for (const route of routes) {
        const routeParts = route.path.split('/').filter(Boolean);

        if (routeParts.length !== pathParts.length) {
            continue;
        }

        const params = {};
        let isMatch = true;

        for (let i = 0; i < routeParts.length; i++) {
            const routePart = routeParts[i];
            const pathPart = pathParts[i];

            if (routePart.startsWith(':')) {
                const paramName = routePart.slice(1);
                params[paramName] = pathPart;
            } else if (routePart !== pathPart) {
                isMatch = false;
                break;
            }
        }

        if (isMatch) {
            return { view: route.view, params };
        }
    }

    return null;
}


// Зберігає масив записів історії конвертацій у localStorage у вигляді JSON-рядка
function saveToLocalStorage(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

// Зчитує масив записів із localStorage та захищає застосунок від помилок пошкодженого JSON
function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return [];
        }
        return JSON.parse(raw);
    } catch (error) {
        console.error('Пошкоджені дані в localStorage:', error);
        return [];
    }
}

// Виводить у консоль загальну кількість доступних валют та курс кожної відносно USD
function showExchangeRates(rates) {
    const currencies = Object.keys(rates);
    console.log(`Усього доступно валют: ${currencies.length}`);

    for (const currency of currencies) {
        console.log(`1 USD = ${rates[currency]} ${currency}`);
    }
}

// Класифікує суму конвертації: визначає, чи перевищує вона заданий поріг
function classifyAmount(result, threshold = 1000000) {
    if (result > threshold) {
        console.log(`Сума ${result} — велика сума (перевищує поріг ${threshold})`);
    } else {
        console.log(`Сума ${result} — звичайна сума (в межах порогу ${threshold})`);
    }
}

// Обчислює конвертацію між двома валютами через базову валюту USD
function calculateConversion(amount, from, to, rates) {
    const amountInUsd = amount / rates[from];
    return amountInUsd * rates[to];
}

/*
// ==========================================
// СТАРИЙ ІМПЕРАТИВНИЙ DOM-КОД (ПРАКТИКУМИ 7-9)
// Тимчасово закоментовано для перенесення в окремі React-компоненти на Кроках 4-7
// ==========================================

let exchangeRates = {
    USD: 1
};

const conversionHistory = [];

const listContainer = document.querySelector('#rates-list');
const ratesCount = document.querySelector('#rates-count');
const ratesInfo = document.querySelector('#rates-info');
const loadingStatus = document.querySelector('#loading-status');
const errorMessage = document.querySelector('#error-message');

const converterForm = document.querySelector('#converter-form');
const amountInput = document.querySelector('#amount-input');
const fromSelect = document.querySelector('#from-select');
const toSelect = document.querySelector('#to-select');
const historyList = document.querySelector('#history-list');
const conversionResult = document.querySelector('#conversion-result');
const refreshBtn = document.querySelector('#refresh-btn');

const placeholderItem = document.querySelector('#rates-list .placeholder');
if (placeholderItem) {
    placeholderItem.remove();
}

converterForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const amount = Number(amountInput.value);
    const fromCurrency = fromSelect.value;
    const toCurrency = toSelect.value;

    const convertedAmount = calculateConversion(amount, fromCurrency, toCurrency, exchangeRates);

    const newRecord = {
        amount: amount,
        from: fromCurrency,
        to: toCurrency,
        result: Number(convertedAmount.toFixed(2))
    };

    conversionHistory.push(newRecord);
    renderHistory(conversionHistory);

    converterForm.reset();
});

fromSelect.addEventListener('change', updateInstantResult);
toSelect.addEventListener('change', updateInstantResult);

if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
        loadExchangeRates();
    });
}

amountInput.addEventListener('input', () => {
    if (amountInput.value !== '' && Number(amountInput.value) <= 0) {
        amountInput.setCustomValidity('Сума має бути додатною');
    } else {
        amountInput.setCustomValidity('');
    }
});

function showLoading(isLoading) {
    if (loadingStatus) {
        loadingStatus.hidden = !isLoading;
    }

    if (refreshBtn) {
        refreshBtn.disabled = isLoading;
    }
}

function showError(message) {
    if (!errorMessage) {
        return;
    }

    if (message) {
        errorMessage.textContent = message;
        errorMessage.hidden = false;
    } else {
        errorMessage.textContent = '';
        errorMessage.hidden = true;
    }
}

function renderRates(rates) {
    listContainer.innerHTML = '';

    const entries = Object.entries(rates);

    for (const [currency, rate] of entries) {
        const listItem = document.createElement('li');
        listItem.textContent = `${currency}: ${rate}`;
        listItem.dataset.rate = rate;

        if (rate > 10) {
            listItem.classList.add('big-rate');
        }

        listContainer.append(listItem);
    }

    if (ratesCount) {
        ratesCount.textContent = `Усього валют у списку: ${entries.length}`;
    }
}

function renderHistory(history) {
    historyList.innerHTML = '';

    for (const record of history) {
        const listItem = document.createElement('li');
        listItem.textContent = `${record.amount} ${record.from} = ${record.result} ${record.to}`;
        listItem.dataset.result = record.result;

        historyList.append(listItem);
    }
}

function updateInstantResult() {
    const amount = Number(amountInput.value);

    if (amountInput.value === '' || amount <= 0) {
        conversionResult.textContent = 'Результат: —';
        return;
    }

    const fromCurrency = fromSelect.value;
    const toCurrency = toSelect.value;
    const result = calculateConversion(amount, fromCurrency, toCurrency, exchangeRates);

    conversionResult.textContent = `Результат: ${amount} ${fromCurrency} = ${result.toFixed(2)} ${toCurrency}`;
}
*/