

export enum UserPreference {
    USERNAME = 'username',
    SERVER_URL = 'serverUrl',
    VOLUME_PRESETS = 'volumePresets',
    STREAM_PRESETS = 'streamPresets',
    SCAN_FOR_DEVICES_ON_STARTUP = 'scanForDevicesOnStartup',
    SIGNAL_METER_STYLE = 'signalMeterStyle',
    CONTROL_STYLE = 'controlStyle',
    GROUP_ORDER = 'groupOrder',
    HOUSEHOLDS = 'households',
    ACTIVE_HOUSEHOLD_ID = 'activeHouseholdId',
    NOW_PLAYING_COVER_ONLY = 'nowPlayingCoverOnly',
    NOW_PLAYING_BACKGROUND = 'nowPlayingBackground',
    VISUALIZER_MODE = 'visualizerMode',
    /** The hidden "Rails" visualizer scene was unlocked (riddle on a mustard wave of the Waves scene). */
    RAILS_UNLOCKED = 'railsUnlocked',
    /** The hidden "Synth" visualizer scene was unlocked (riddle on the blue wave of the Waves scene). */
    SYNTH_UNLOCKED = 'synthUnlocked',
}