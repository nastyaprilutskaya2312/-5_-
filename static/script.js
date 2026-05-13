/* ================================================================
   БЛОК 1: ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ И НАСТРОЙКИ
   Назначение: хранение состояния приложения (цвета рамок, уверенность, canvas)
   ================================================================ */

// Хранилище цветов для рамок объектов (ключ = имя класса, значение = цвет)
var bounding_box_colors = {};

// Текущий порог достоверности для отображения предсказаний (0.6 = 60%)
// КЛЮЧЕВАЯ ПЕРЕМЕННАЯ: изменяется через ползунок в интерфейсе
var user_confidence = 0.6;

// Список доступных цветов для рамок объектов
var color_choices = [
  "#C7FC00", "#FF00FF", "#8622FF", "#FE0056", "#00FFCE",
  "#FF8000", "#00B7EB", "#FFFF00", "#0E7AFE", "#FFABAB", "#0000FF", "#CCCCCC"
];

// Флаг, указывающий, был ли уже инициализирован canvas (для одноразовой настройки)
var canvas_painted = false;

// Получение ссылки на canvas-элемент из DOM
var canvas = document.getElementById("video_canvas");
// Получение 2D-контекста для рисования на canvas
var ctx = canvas.getContext("2d");

// КЛЮЧЕВОЙ ОБЪЕКТ: InferenceEngine из библиотеки inferencejs
// Отвечает за загрузку и запуск модели Roboflow
const inferEngine = new inferencejs.InferenceEngine();

// Идентификатор воркера модели (позволяет обращаться к загруженной модели)
var modelWorkerId = null;

/* ================================================================
   БЛОК 2: ФУНКЦИЯ ОБНАРУЖЕНИЯ ОБЪЕКТОВ НА ВИДЕОПОТОКЕ
   Назначение: основной цикл обработки кадров (рекурсивный)
   ================================================================ */
function detectFrame() {
  // Если модель ещё не загружена, пропускаем обработку и планируем следующий кадр
  if (!modelWorkerId) return requestAnimationFrame(detectFrame);

  // КЛЮЧЕВАЯ ФУНКЦИЯ: inferEngine.infer() - выполняет инференс модели
  // Входные данные: ID воркера и изображение (кадр из видео)
  // Выходные данные: массив предсказаний (класс, уверенность, координаты)
  inferEngine.infer(modelWorkerId, new inferencejs.CVImage(video)).then(function(predictions) {

    // --- ПЕРВОНАЧАЛЬНАЯ ИНИЦИАЛИЗАЦИЯ (выполняется 1 раз) ---
    if (!canvas_painted) {
      var video_start = document.getElementById("video1");

      // Позиционирование canvas поверх видео (абсолютное позиционирование)
      canvas.style.top = video_start.top + "px";
      canvas.style.left = video_start.left + "px";
      canvas.style.position = "absolute";
      video_start.style.display = "block";
      canvas.style.display = "absolute";
      canvas_painted = true;

      // Скрываем индикатор загрузки
      var loading = document.getElementById("loading");
      loading.style.display = "none";
    }

    // Планируем следующий кадр (рекурсивный вызов)
    requestAnimationFrame(detectFrame);

    // Очищаем canvas от предыдущих рамок
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Отрисовываем рамки вокруг обнаруженных объектов
    if (video) {
      drawBoundingBoxes(predictions, ctx)
    }
  });
}

/* ================================================================
   БЛОК 3: ОТРИСОВКА РАМОК (BOUNDING BOXES)
   Назначение: визуализация результатов распознавания на canvas
   ================================================================ */
function drawBoundingBoxes(predictions, ctx) {
  // Проходим по всем предсказаниям модели
  for (var i = 0; i < predictions.length; i++) {
    var confidence = predictions[i].confidence;

    // КЛЮЧЕВАЯ ЛОГИКА: фильтрация по порогу достоверности
    // Если уверенность ниже user_confidence — пропускаем предсказание
    if (confidence < user_confidence) {
      continue
    }

    // --- Присвоение цвета рамке (фиксированный цвет для каждого класса) ---
    if (predictions[i].class in bounding_box_colors) {
      ctx.strokeStyle = bounding_box_colors[predictions[i].class];
    } else {
      var color = color_choices[Math.floor(Math.random() * color_choices.length)];
      ctx.strokeStyle = color;
      // Удаляем использованный цвет из списка доступных
      color_choices.splice(color_choices.indexOf(color), 1);
      bounding_box_colors[predictions[i].class] = color;
    }

    var prediction = predictions[i];

    // КЛЮЧЕВОЕ ПРЕОБРАЗОВАНИЕ: перевод формата bbox
    // Модель возвращает центр (x, y), ширину и высоту
    // Преобразуем в левый верхний угол для отрисовки
    var x = prediction.bbox.x - prediction.bbox.width / 2;
    var y = prediction.bbox.y - prediction.bbox.height / 2;
    var width = prediction.bbox.width;
    var height = prediction.bbox.height;

    // --- ОТРИСОВКА РАМКИ ---
    ctx.rect(x, y, width, height);
    ctx.fillStyle = "rgba(0, 0, 0, 0)";  // Прозрачная заливка
    ctx.fill();

    ctx.strokeStyle = ctx.strokeStyle;
    ctx.lineWidth = "4";
    ctx.strokeRect(x, y, width, height);

    // --- ОТРИСОВКА ПОДПИСИ (класс + процент уверенности) ---
    ctx.font = "25px Arial";
    ctx.fillText(prediction.class + " " + Math.round(confidence * 100) + "%", x, y - 10);
  }
}

/* ================================================================
   БЛОК 4: ЗАПУСК ВЕБ-КАМЕРЫ И ИНИЦИАЛИЗАЦИЯ МОДЕЛИ
   Назначение: запрос доступа к камере, создание видеопотока, загрузка модели
   ================================================================ */
function webcamInference() {
  // Показываем индикатор загрузки
  var loading = document.getElementById("loading");
  loading.style.display = "block";

  // КЛЮЧЕВАЯ ФУНКЦИЯ: navigator.mediaDevices.getUserMedia()
  // Запрашивает доступ к веб-камере пользователя
  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "environment" } }) // facingMode: "environment" - задняя камера
    .then(function(stream) {
      // Создаём элемент video для отображения видеопотока
      video = document.createElement("video");
      video.srcObject = stream;
      video.id = "video1";
      video.style.display = "none";  // Скрываем, пока не готово
      video.setAttribute("playsinline", "");

      // Вставляем video после canvas
      document.getElementById("video_canvas").after(video);

      // Когда метаданные видео загружены — запускаем воспроизведение
      video.onloadedmetadata = function() {
        video.play();
      }

      // Когда видео готово к воспроизведению — настраиваем размеры
      video.onplay = function() {
        height = video.videoHeight;
        width = video.videoWidth;

        // Устанавливаем размеры видео и canvas (640x480 для отображения)
        video.width = width;
        video.height = height;
        video.style.width = 640 + "px";
        video.style.height = 480 + "px";

        canvas.style.width = 640 + "px";
        canvas.style.height = 480 + "px";
        canvas.width = width;
        canvas.height = height;

        document.getElementById("video_canvas").style.display = "block";
      };

      ctx.scale(1, 1);

      // КЛЮЧЕВАЯ ФУНКЦИЯ: inferEngine.startWorker()
      // Загружает модель Roboflow по параметрам из index.html
      // Параметры: имя модели, версия, API-ключ, порог достоверности
      inferEngine.startWorker(MODEL_NAME, MODEL_VERSION, publishable_key, [{ scoreThreshold: CONFIDENCE_THRESHOLD }])
        .then((id) => {
          modelWorkerId = id;  // Сохраняем ID воркера для последующих вызовов
          // Запускаем цикл обнаружения объектов
          detectFrame();
        });
    })
    .catch(function(err) {
      console.log(err);  // Обработка ошибок (например, отказ доступа к камере)
    });
}

/* ================================================================
   БЛОК 5: УПРАВЛЕНИЕ ПОРОГОМ ДОСТОВЕРНОСТИ (CONFIDENCE)
   Назначение: обновление значения confidence при движении ползунка
   ================================================================ */
function changeConfidence () {
  // Считываем значение ползунка (1-100) и делим на 100 для получения дроби (0.01-1.00)
  user_confidence = document.getElementById("confidence").value / 100;
}

// КЛЮЧЕВОЙ ОБРАБОТЧИК: при изменении ползунка вызывается changeConfidence
document.getElementById("confidence").addEventListener("input", changeConfidence);

/* ================================================================
   БЛОК 6: ТОЧКА ВХОДА В ПРИЛОЖЕНИЕ
   Назначение: запуск основного процесса при загрузке страницы
   ================================================================ */
webcamInference();