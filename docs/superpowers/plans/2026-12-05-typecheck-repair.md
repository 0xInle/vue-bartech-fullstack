# План исправления typecheck IndieBar

**Цель:** устранить 138 диагностик `pnpm typecheck` в текущем рабочем дереве, сохранив строгую проверку TypeScript и не меняя продуктовые правила.

**Подход:** исправлять первопричины группами: сначала границы API и сгенерированные DTO, затем типы продукции, архива и калькулятора, расписание и оставшиеся ошибки интерфейса. После каждой группы повторно запускать typecheck, чтобы не переносить ошибки между компонентами.

**Стек:** TypeScript, Nuxt 4, Vue 3, сгенерированный Orval клиент API, PrimeVue.

**Основание:** `ARCHITECTURE.md` (строгий TypeScript, контракт API и CI); список диагностик получен запуском `pnpm --filter @indiebar/web typecheck`.

## Ограничения

- Не отключать `strict`, не добавлять `any` для сокрытия ошибок и не менять генератор API для обхода несовпадений.
- Считать backend и OpenAPI источниками контрактов; пользовательские сценарии и права не менять.
- Не создавать и не запускать тесты без отдельного согласования; использовать существующие статические проверки.
- Сохранять все текущие изменения рабочего дерева, включая ранее сгенерированные файлы API.
- При изменении интерфейсных компонентов сверяться с `UI_COMPONENT_STYLES.md`, профильным разделом `UI_AND_NAVIGATION.md` и кодовыми образцами; не менять внешний вид в рамках починки типов.

## Области ревью

- Ответ API без тела (`204`) не должен приводить к чтению полей у `void`.
- Необязательные значения расписания и членства должны проверяться до использования и отправки.
- Новые обязательные поля DTO должны заполняться по реальному контракту API.
- Значения событий и ref-компонентов PrimeVue должны соответствовать типам компонентов.
- Исправления не должны расширять доступ, менять переходы ролей или скрывать ошибки API.

---

### Этап 1: Контракты API и обработка ответов

**Файлы:**

- `apps/web/app/utils/api-response.ts`
- `apps/web/app/features/archive/composables/useProductArchive.ts`
- `apps/web/app/features/internal-support/composables/useInternalSupportQueue.ts`
- `apps/web/app/features/schedule/composables/useSchedule.ts`
- `apps/web/app/features/support/composables/useSupportConversation.ts`
- `apps/web/app/features/support/composables/useSupportRequests.ts`
- `apps/web/app/features/workspace/composables/useVenueWorkspace.ts`
- При необходимости — соответствующие операции в `packages/api-client/src/generated/`; менять их только повторной генерацией из актуального OpenAPI.

**Результат:** вызовы `requestApi` и `apiFetch` согласованы с реальными типами ответов, включая ошибки и ответы без тела; типы сгенерированного клиента остаются производными от OpenAPI.

- [ ] Сверить диагностики с типами соответствующих API-операций и определить тип ответа для каждого вызова.
- [ ] Исправить только неверную границу/вызов, сохранить проверку кода HTTP-ответа и обработку значений `null`.
- [ ] Запустить `pnpm --filter @indiebar/web typecheck`; результат — ошибки этапа 1 устранены, оставшиеся ошибки сгруппированы отдельно.

### Этап 2: Продукция, архив и калькулятор

**Файлы:**

- `apps/web/app/features/archive/components/ArchiveActionButton.vue`
- `apps/web/app/features/archive/components/ArchiveListScreen.vue`
- `apps/web/app/features/archive/components/ArchiveRestoreDialog.vue`
- `apps/web/app/features/archive/components/PermanentDeleteActionButton.vue`
- `apps/web/app/features/cocktails/components/CocktailComponentRows.vue`
- `apps/web/app/features/cocktails/components/CocktailFormDrawer.vue`
- `apps/web/app/features/garnishes/components/GarnishComponentRows.vue`
- `apps/web/app/features/garnishes/components/GarnishFormDrawer.vue`
- `apps/web/app/features/internal-service-access/components/InternalServiceProductsScreen.vue`
- `apps/web/app/features/preparations/components/PreparationComponentRows.vue`
- `apps/web/app/features/preparations/components/PreparationFormDrawer.vue`
- `apps/web/app/features/products/components/IngredientSelector.vue`
- `apps/web/app/features/products/components/LocalIngredientCreateForm.vue`
- `apps/web/app/features/products/components/LocalIngredientListScreen.vue`
- `apps/web/app/features/products/components/ProductCostCalculator.vue`
- `apps/web/app/features/products/components/WorkspaceProductSearchResults.vue`

**Результат:** модели интерфейса соответствуют DTO, планы и ссылки с типом `null` сужаются проверками, селекты и ввод сохраняют только допустимые значения.

- [ ] Сверить локальные типы с актуальными DTO и union-типами сгенерированного API-клиента.
- [ ] Устранить несовместимости, не меняя расчёт себестоимости, архивацию, восстановление и окончательное удаление.
- [ ] Запустить `pnpm --filter @indiebar/web typecheck`; результат — ошибки этапа 2 устранены.

### Этап 3: Расписание и состав команды

**Файлы:**

- `apps/web/app/features/schedule/components/ScheduleScreen.vue`
- `apps/web/app/features/schedule/composables/useTodayShiftRoster.ts`
- `apps/web/app/features/team/components/TeamManagementContent.vue`
- `apps/web/app/features/team/components/TeamTerminationPanel.vue`

**Результат:** неполные даты, индексы, membership ID и отсутствующие строки команды проверяются до использования; расписание и полномочия не меняются.

- [ ] Исправить обращения к отсутствующим индексам и переменным, подтвердив источник каждой сущности.
- [ ] Добавить сужение типов для `undefined` и `null` без значений-заглушек.
- [ ] Запустить `pnpm --filter @indiebar/web typecheck`; результат — ошибки этапа 3 устранены.

### Этап 4: Оставшиеся экраны, компоненты и сборочные типы

**Файлы:**

- `apps/web/app/components/entrypoints/PublicEntryScreen.vue`
- `apps/web/app/features/cocktails/components/CocktailCategorySelect.vue`
- `apps/web/app/features/cocktails/components/CocktailGarnishSelect.vue`
- `apps/web/app/features/cocktails/components/CocktailReferenceSelect.vue`
- `apps/web/app/features/exports/components/ProductExportsScreen.vue`
- `apps/web/app/features/garnishes/components/GarnishListScreen.vue`
- `apps/web/app/features/preparations/components/PreparationCategorySelect.vue`
- `apps/web/app/features/preparations/components/PreparationListScreen.vue`
- `apps/web/app/features/support/components/SupportScreen.vue`
- `apps/web/app/plugins/primevue-locale.ts`
- `apps/web/nuxt.config.ts`

**Результат:** проверки состояний начального экрана, событий и ссылок на overlay-компоненты PrimeVue, неизменяемых опций и локализации соответствуют фактическим API библиотек.

- [ ] Уточнить допустимые значения и публичные типы компонентов по установленным версиям.
- [ ] Исправить несоответствия без отключения проверок и без несвязанных визуальных изменений.
- [ ] Запустить `pnpm typecheck`; результат — 0 ошибок TypeScript.

### Итоговая проверка

- [ ] `pnpm lint` — успешно.
- [ ] `pnpm typecheck` — успешно.
- [ ] `pnpm prisma:validate` — успешно.
- [ ] `pnpm build` — успешно.
- [ ] `pnpm api:check` — успешно в среде с совместимым Git и чистым индексом сгенерированных API-файлов.
- [ ] Не запускать тесты и не менять правила защиты GitHub до успешной проверки текущего набора CI.
