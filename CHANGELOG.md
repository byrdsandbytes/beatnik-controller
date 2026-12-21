# Changelog
## [Unreleased]

### Added
- Add AirPlay settings (Shairport Sync volume and playback options) on AirPlay stream pages
- Add reset for the CamillaDSP clipped samples counter in the DSP health strip
- Add Vinyl scene to the visualizer
- Show installed component versions on the hardware info page
- Add pre-release (beta) channel and Raspotify to device updates (expert mode)
- Support the Beatnik API on the new port 4410 and the old port 3000

### Changed
- Volume sliders only change by dragging the knob; tapping the track does nothing
- Pull down to refresh instead of a refresh button on device and client pages
- Clean up device info, hardware info, server status and settings pages
- Show alerts and popovers dark, also in light mode

### Fixed
- Fix scrolling issue on Android

## [0.8.4] - 2026-12-04

### Added
- Add music visualizer driven by CamillaDSP signal levels, with VU, Lava, Waves and Auto scenes, the playing song as caption and two hidden scenes (Synth, Rails)
- Add multiple households
- Add reordering of groups on the devices page
- Add stream details page with raw JSON view
- Add full screen views for Now Playing and CamillaDSP
- Add demo mode (demo server and CamillaDSP)
- Add speakers to the database: Akai SW-155, Argon Forus 5, Heco Aurora XT 300, Canton GLE 15 OnWall, Magnat Monitor S30, KEF LS50 Meta, Piega TS 3 and DALI Zensor 1
- Add `hidden` flag for speakers in the database

### Changed
- New card design with neumorphism on dashboard, devices and streams
- Remove rounded corners on controls and cards
- Harmonize typography (IBM Plex Mono Medium for headings) and the headers of all tab pages
- Restructure the menu page
- Show the hostname on device cards
- Show action sheets dark and adapt the color scheme to the black primary color
- Avoid volume jumps from accidental touches on the player toolbar
- Move device update and client info into components and add a host address service

### Fixed
- Fix connection loss when Snapcast reports an IPv6 address first
- Fix dark mode player toolbar [BA-21]
- Fix dark mode issues with the black primary color
- Fix alert focus styles
- Fix visualizer clipping when navigating back
- Disable the browser fullscreen API in the native apps (broke the layout)

## [0.8.3] - 2026-11-27

### Added
- Add screenshot automation scripts and mock server state
- Add release notes

### Changed
- Update tested devices list and attribute testers

## [0.8.2] - 2026-11-18

### Added
- Cache system info
- Extract hardware info into its own component

### Changed
- Use crossfade animation for page transitions
- Improve DSP loading cycle when returning from background
- Clean up client info component and CamillaDSP service

### Fixed
- Fix scrolling issues on wifi setup page
- Fix livereload issues with Capacitor

## [0.8.1] - 2026-11-16

### Added
- Add full screen DSP view
- Add DSP health strip

### Changed
- Format signal level visuals
- Clean up dark mode
- Various styling fixes

## [0.8.0] - 2026-11-13

### Added
- Add server status screen with usage info
- Add signal level visuals (VU meter, gauge) with user-selectable style
- Add rotary and key logic demo
- Add per-client device updating
- Make client info accessible from zeroconf page

### Changed
- Move signal level to its own component
- Outsource and restyle range slider
- Use color variables and reduce console logging

### Fixed
- Fix BLE connection issues on iOS
- Add error handling on server status screen

## [0.7.10] - 2026-10-30

### Changed
- Adapt to new mdns plugin version

### Fixed
- Fix iOS build issues

## [0.7.3] - 2026-10-17

### Added
- Add device updating logic and screen
- Add CamillaDSP line-in (POC)

### Changed
- Refactor update logic
- Adapt to Apple's new BLE permission system

## [0.7.2] - 2026-10-14

### Added
- Add long press on group preview to choose speaker image
- Add "All" segment to speaker selection
- Add JBL XTi 20 and Beatnik device images to speaker database
- Add empty speaker option
- Add big "Add Device" button on dashboard

### Changed
- Base player toolbar on groups instead of streams
- Move demo mode to menu
- Clean up speaker selection component
- Load speaker data on device details page

### Fixed
- Fix speaker type segments in speaker selection
- Fix speaker image not refreshing after selection

### Removed
- Remove EEPROM matching logic dev info

## [0.7.1] - 2026-10-13

### Added
- Add wifi band readout

## [0.7.0] - 2026-10-07

### Added
- Add system info routes
- Add frequency and band info

### Fixed
- Fix deployment target on iOS

## [0.6.1] - 2026-09-20

### Added
- Add changelog

### Changed
- Refactor CamillaDSP service
- Update mdns dependency

## [0.6.0] - 2026-07-28

### Added
- Add stream album art to toolbar
- Add rebooting and restarting functions
- Add loading spinners and wifi check in setup
- Add formatting for system info

### Changed
- Replace zeroconf plugin with mdns plugin

### Fixed
- Fix zeroconf issues on Android
- Fix issues during setup

## [0.5.8] - 2026-07-20

### Added
- Add stream pic fallback

### Changed
- Format telemetry info
- Update README

## [0.5.7] - 2026-07-08

### Added
- Add setting for auto scan
- Add zeroconf clearing func

### Changed
- Improve fonting based on system font

### Fixed
- Fix volume presets
- Clear services on page leave
- Close modal on nav
- Fix fonting overlay issues

## [0.5.6] - 2026-06-14

### Added
- Add pipe stream asset

### Changed
- Refine theme color definitions and variables

## [0.5.5] - 2026-05-27

### Added
- Add Mopidy (POC) support, control, visuals, and presets

## [0.5.4] - 2026-05-08

### Added
- Display system info and alerts
- Allow system reboot

## [0.5.3] - 2026-04-18

### Added
- Add volume and fade presets editing
- Add system endpoints and LED UI
- Add line DSP for rdm20

### Fixed
- Fix Snapcast volume knob jumping
- Fix UI clipping and card issues

## [0.5.2] - 2026-04-03

### Added
- Add Dark Mode and adaptations

### Fixed
- Fix card colors

## [0.5.1] - 2026-03-31

### Added
- Handle CamillaDSP configuration and websocket reading
- Add cover art data service and placeholder image

### Fixed
- Fix zeroconf functionality
- Purge state and wait to reconnect properly
- Fix connection button handling

## [0.5.0] - 2026-03-24

### Changed
- Minor internal fixes and merges

## [0.4.9] - 2026-03-24

### Added
- Add pull-to-refresh on the dashboard

### Changed
- Cleanup Snapcast service

### Fixed
- Fix server setup logic

## [0.4.8] - 2026-03-10

### Added
- Implement soundcard picker and complete setup process

### Fixed
- Fix issue with streams hidden by the bottom section
- Fix Docker container not restarting properly

## [0.4.6] - 2026-02-24

### Added
- Add beatnik TCP scan
- Add soundcard images and device reordering

### Changed
- Polish various screens and UI refinements
- Abstract client details component

### Fixed
- Fix player toolbar spacing and breakpoints

## [0.4.3] - 2026-01-27

### Added
- Add HTTPS setup using beatnik-server, Caddy, and Nginx

## [0.4.1] - 2026-01-09

### Added
- Add reusable CamillaDSP component and styling
- Add initial version of BLE WiFi provisioning

## [0.4.0] - 2025-11-25

### Added
- Establish BLE connection (bleno POC)
- Add CamillaDSP websocket tests and config model
- Add Zeroconf checking for local Snapcast servers
- Add server setup POC

## [0.3.1] - 2025-08-30

### Changed
- Reorganize README and Docker build pipeline

## [0.3.0] - 2025-08-30

### Added
- Add livereload command for native platform development

### Fixed
- Fix tabbar issue on iPad


## [0.2.2] - 2025-08-12

### Added
- Add missing android icon
- Add Android assets
- Add terms of service
- Add privacy policy

### Fixed
- Fix navigation for iPad
- Adapt device detail navigation to prevent screen squeeze
- Fix navigation issues resulting in cropped of screens
- Hide modal when user leaves tab view
- Fix webview serving over https while snapcast websocket is not served over wss

### Changed
- Make "stream" routing standalone
- Adapt client navigation
- Format changelog

### Removed
- Remove deprecated getclient func
- Remove codeql.yml workflow

## [0.2.1] - 2025-08-01

### Added
- Add changelog

## [0.2.0] - 2025-07-23

### Added
- Add group, server and stream requests
- Add client mutation functions
- Connect to state in app component, add triggers for foreground and background events
- Handle mobile page lifecycles
- Add client name to selectors and list
- Add client detail page
- Add indicator fab logic
- Add first version of github workflows
- Add user preference hostname
- Key value store for user peferences, variable hostname, menu page, settings page
- Add preview screen
- Add basic readme
- Add device details page
- Add devices page
- Extend snapcast service with group functions
- Add haptic feedback
- Add capacitor and compile iOS POC
- Add font
- Add icons

### Changed
- Update docker-compose.yml
- Improve readme
- Update readme with docker setup
- Standardize server naming
- Rename project
- Shift snapcast server url to env
- Improve change detection
- Decrease playertoolbar size
- Refactoring state management
- Handling states
- Setting up snapcast connection
- First hacky version of services and ui
- Tab routing
- Handle websocket notifications
- Improve realtiminess
- Clean up naming
- Routing
- Player toolbar formatting

### Fixed
- Fix desktop slider issues
- Fix broken link
- Fix title
- Fix disappearing range
- Hacky fix for overlapping tabbar

### Removed
- Remove double linting
- Remove old user preference service
- Remove deprecated service impor
- Remove old server stauts
- Remove old imports
- Clean up old service
- Remove auto generated assets, pages and components
- Removed over-engineered "desired" and "reported" state logic

## [0.1.0] - 2025-07-14

### Added
- Add contributing and app compile infos
- Add docker installation guide
- Add docker setup
- Add favicon

### Changed
- Update readme

## [0.0.3] - 2025-07-13

### Added
- User preferences in dashboard, loading and error handling

### Changed
- Clean up naming
- Routing

### Fixed
- Prevent range jitter if multiple apps are connected

## [0.0.2] - 2025-06-22

### Added
- Create LICENSE

### Changed
- Rename project
- Shift snapcast server url to env

### Removed
- Clean up old service
- Remove auto generated assets, pages and components

### Changed
- Refactored state management
- Use base64 for art data
- Add android platform to gitignore configuration

### Added
- Add mock server for testing
- Add proof-of-concept for speaker selection
