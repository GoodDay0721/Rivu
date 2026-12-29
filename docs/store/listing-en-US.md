# Rivu · English listing draft

## Name

Rivu

## Short description

Add direct exceptions to a local proxy in Microsoft Edge. Save separate campus and home profiles. Auto detection needs a companion.

## Description

Already use a local proxy in Microsoft Edge? Rivu lets you specify which destinations should skip that proxy, for example campus learning sites or a home network device. It starts paused. You choose a profile and review your rules before enabling it for all normal windows in the current Edge profile.

Use exact hostnames, wildcard subdomains, IPv4 addresses or IPv4 networks. Network rules match IP literals in URLs only. Preview the rules offline without visiting a website. Switch between a Zhejiang University template and custom configurations. The current interface is in Simplified Chinese.

Manual mode requires an existing HTTP proxy on 127.0.0.1. Enter its port and include any needed exceptions. Manual mode replaces the browser proxy configuration. It does not import system exceptions or track changing ports. Pause Rivu if that proxy stops.

Automatic mode requires a separately installed Rivu companion for the store edition and permission for native messaging. Supported configurations include a single local BoostNet HTTP proxy on Windows 11 x64 and specific GNOME proxy configurations on Ubuntu 24.04. The companion reads local proxy settings. If the companion disconnects or the configuration is unsupported, Rivu releases its own override. System settings may then allow direct connections.

Profiles are kept locally. Rivu does not supply a VPN, a proxy service, campus access or a kill switch. It does not modify system routes or DNS. Review active rules after changing networks. This independent project is not affiliated with the university or proxy vendors.
