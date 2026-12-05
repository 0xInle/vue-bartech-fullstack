# Реализация читаемых адресов рабочих пространств

> **Для исполнителя:** следовать плану по шагам и использовать `superpowers:executing-plans` для выполнения в текущей сессии.

**Цель:** заменить UUID компании и заведения в адресах клиентского приложения стабильными читаемыми slug-ами.

**Архитектура:** хранить уникальные текущие slug-и компании и заведений отдельно от их UUID. Список рабочих пространств передаёт текущие slug-и и прежние псевдонимы; сервер разрешает slug через `GET /organizations/workspaces/:companySlug/venues/:venueSlug`, а клиент использует полученные UUID для остальных API и ключей запросов. Старые UUID-адреса и прежние slug-и перенаправляются на канонический URL.

**Технологии:** Nuxt 4, Vue 3, NestJS 11, Prisma 7, PostgreSQL, OpenAPI и сгенерированный API-клиент.

**Спецификация:** `docs/superpowers/specs/2026-12-04-readable-workspace-urls-design.md`.

## Общие ограничения

- Сервер остаётся единственным источником полномочий; URL не выдаёт доступ.
- API-маршруты продолжают принимать UUID компании и заведения.
- Не создавать и не запускать тесты без отдельной команды пользователя.
- Не запускать браузер или визуальную проверку без прямой команды пользователя.
- Изменение Prisma-схемы включает миграцию, генерацию Prisma Client, применение миграции к локальной БД и проверку `prisma migrate status`.
- Обновлять только относящиеся к маршрутам документацию и код, сохраняя посторонние пользовательские изменения.

## Файлы и области ответственности

- `packages/database/prisma/organizations.prisma` и новая миграция — канонические slug-и и история прежних адресов.
- `packages/backend-organizations/src/organizations.service.ts`, `organization-invitations.service.ts` и `workspace.dto.ts` — создание slug-ов, доступные рабочие контексты и разрешение текущего или прежнего slug-а.
- `packages/backend-identity/src/auth/authentication.service.ts` — включение slug-ов в текущую сессию пользователя.
- `apps/web/app/types/user-workspaces.ts` и новый общий composable маршрутов — типы и построение канонических адресов.
- `apps/web/app/features/workspace/composables/useVenueWorkspace.ts` и `apps/web/app/features/organizations/components/EmptyCompanyPageScreen.vue` — разрешение slug-ов и совместимость UUID-маршрутов.
- Ссылки: `ArchiveActionButton.vue`, `ArchiveListScreen.vue`, `ArchiveProductDrawer.vue`, `PermanentDeleteActionButton.vue`, `CocktailListScreen.vue`, `ProductExportsScreen.vue`, `GarnishCardDrawer.vue`, `GarnishListScreen.vue`, `AccountProfilePanel.vue`, `EmptyCompanyPageScreen.vue`, `OrganizationCompanyGroup.vue`, `OrganizationLifecyclePanel.vue`, `OrganizationVenueCard.vue`, `PreparationCardDrawer.vue`, `PreparationListScreen.vue`, `ProductCardActions.vue`, `WorkspaceProductSearch.vue`, `SupportLegacyRedirect.vue`, `WorkspaceShell.vue`, `useVenueWorkspace.ts`, `chefs.vue` и `team/index.vue`.
- Справки модулей с описанными маршрутами: `apps/web/app/features/garnishes/README.md`, `preparations/README.md` и `support/README.md`.
- `packages/api-client/openapi.json` и `packages/api-client/src/generated` — генерация из обновлённого OpenAPI-контракта.
- `DATA_MODEL.md`, `ARCHITECTURE.md` и `UI_AND_NAVIGATION.md` — модель хранения и каноническая схема пользовательских URL.

## Фокус ревью

- Два одноимённых заведения разных компаний имеют независимые адреса; два одноимённых заведения одной компании разрешаются уникальным slug-ом.
- Прежний slug после смены названия ведёт только к тому же рабочему пространству.
- UUID в старом адресе разрешается и перенаправляется после загрузки действительной сессии.
- Неизвестный slug и slug недоступного пользователю заведения показывают общий отказ без раскрытия существования объекта.
- Внутренние API-вызовы, ключи кеша и служебные маршруты продолжают использовать UUID.

## План работ

### Задача 1. Модель slug-ов и миграция

**Файлы:** `packages/database/prisma/organizations.prisma`, новая миграция в `packages/database/prisma/migrations/`.

- [x] Добавить отдельные поля текущего slug-а для компании и заведения с ограничениями уникальности по спецификации.
- [x] Добавить таблицы псевдонимов с внешними ключами и ограничениями уникальности в нужной области.
- [x] Заполнить slug-и существующих строк детерминированной транслитерацией; для конфликтов использовать суффикс идентификатора.
- [x] Создать миграцию, проверить Prisma-схему и сгенерировать Prisma Client.
- [x] Применить миграцию к локальной базе и убедиться, что `prisma migrate status` сообщает об актуальной схеме.

### Задача 2. Серверное создание и разрешение адресов

**Файлы:** `packages/backend-organizations/src/organizations.service.ts`, `organization-invitations.service.ts`, `workspace.dto.ts`, `packages/backend-identity/src/auth/authentication.service.ts`, связанные DTO и контроллеры `apps/backend/src/organizations/`.

- [x] Генерировать уникальный slug при создании первой компании, прямом создании компании, создании заведения и завершении приглашения на новое заведение.
- [x] Включить текущие slug-и и исторические псевдонимы в авторизованный список рабочих пространств и ответ контекста.
- [x] Добавить серверное разрешение компании и заведения по текущему либо прежнему slug-у с обязательной проверкой членства.
- [x] Сохранить получение рабочего контекста по UUID для совместимости старых адресов.
- [x] Обеспечить канонический переход после регистрации/создания и совместимость UUID-перехода после принятия приглашения.
- [x] Обновить OpenAPI и сгенерировать API-клиент.

### Задача 3. Канонические Nuxt-маршруты

**Файлы:** `apps/web/app/types/user-workspaces.ts`, новый composable маршрутов, `useVenueWorkspace.ts`, `EmptyCompanyPageScreen.vue`, компоненты ссылок и переходов из областей, перечисленных выше, а также страницы `chefs.vue` и `team/index.vue`.

- [x] Построить общий генератор адреса компании/заведения и использовать его для всех внутренних ссылок.
- [x] Разрешать текущие и прежние slug-и в контекст с внутренними UUID перед запросом рабочего пространства.
- [x] Для UUID-маршрутов и прежних slug-ов переходить на актуальный канонический URL.
- [x] Обновить адреса пустой компании и переходы после регистрации, принятия приглашения, выхода и закрытия.
- [x] Оставить маршруты служебного доступа и адреса API без изменений.

### Задача 4. Документация и статическая проверка

**Файлы:** `DATA_MODEL.md`, `ARCHITECTURE.md`, `UI_AND_NAVIGATION.md`.

- [x] Описать поля slug, разрешение исторических адресов и сохранение UUID для API и проверки прав.
- [x] Указать новую каноническую схему URL и совместимость старых UUID-адресов.
- [x] Выполнить форматирование затронутых файлов.
- [x] Выполнить Prisma validate/generate, применить миграцию, проверить `prisma migrate status`, обновить OpenAPI, выполнить lint затронутого кода и web/backend build.
- [ ] `pnpm api:check` не запускался: он сравнивает сгенерированные файлы с `HEAD`, поэтому до фиксации ожидаемых OpenAPI-изменений проверка неизбежно сообщает о diff; OpenAPI и клиент пересобраны `pnpm api:generate`.
- [x] Не запускать тесты и браузерную проверку без отдельной команды пользователя.
