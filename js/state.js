// js/state.js
export function safeJSONParse(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        console.warn(`Corrupted localStorage key "${key}", resetting to default.`, e);
        return fallback;
    }
}

export const State = {
    USER_ID: null,
    isAppReady: false,
    globalTasks: safeJSONParse('upsc_tasks_data', []),
    customTopics: safeJSONParse('upsc_custom_topics', []),
    syllabusTree: {},
    isTreeLoaded: false,
    globalHabits: safeJSONParse('upsc_habits_data', []),
    sleepData: safeJSONParse('upsc_sleep_data', {}),
    quoteBank: safeJSONParse('upsc_quotes_data', []),
    flashcardData: safeJSONParse('upsc_flashcards_data', []),
    pomodoroStats: safeJSONParse('upsc_pomodoro_stats', { history: {}, taskTimes: {}, syllabusTimes: {}, ratio: {} }),
    customDurations: safeJSONParse('upsc_timer_durations', { focus: 25 * 60, break: 5 * 60 })
};

export function hydrateStateFromLocalStorage() {
    State.globalTasks = safeJSONParse('upsc_tasks_data', []);
    State.customTopics = safeJSONParse('upsc_custom_topics', []);
    State.globalHabits = safeJSONParse('upsc_habits_data', []);
    State.sleepData = safeJSONParse('upsc_sleep_data', {});
    State.quoteBank = safeJSONParse('upsc_quotes_data', []);
    State.flashcardData = safeJSONParse('upsc_flashcards_data', []);
    State.pomodoroStats = safeJSONParse('upsc_pomodoro_stats', { history: {}, taskTimes: {}, syllabusTimes: {}, ratio: {} });
    State.customDurations = safeJSONParse('upsc_timer_durations', { focus: 25 * 60, break: 5 * 60 });
    State.isTreeLoaded = false;
}