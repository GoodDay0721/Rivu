//go:build windows && amd64

package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const regPath = "SOFTWARE\\Microsoft\\Edge\\NativeMessagingHosts\\" + hostName

var foreign = errors.New("目标属于其他安装，已停止操作")

func hostManifest(exe string) []byte {
	body, _ := json.MarshalIndent(map[string]any{
		"name": hostName, "description": "Rivu read-only Windows proxy adapter",
		"type": "stdio", "path": exe, "allowed_origins": []string{origin},
	}, "", "  ")
	return body
}

// Refuse redirected or unrelated existing paths, including NTFS junctions.
func inspect(path string, directory bool) (bool, error) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return false, err
	}
	attrs, err := windows.GetFileAttributes(p)
	if os.IsNotExist(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if attrs&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
		(attrs&windows.FILE_ATTRIBUTE_DIRECTORY != 0) != directory {
		return false, foreign
	}
	return true, nil
}

func replace(path string, body []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".rivu-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, writeErr := tmp.Write(body)
	closeErr := tmp.Close()
	if writeErr != nil {
		return writeErr
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(tmp.Name(), path)
}

func checkRegistration(manifest string) (bool, error) {
	key, err := registry.OpenKey(registry.CURRENT_USER, regPath, registry.READ|registry.WOW64_64KEY)
	if errors.Is(err, registry.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	defer key.Close()
	value, _, err := key.GetStringValue("")
	if err != nil || !strings.EqualFold(value, manifest) {
		return false, foreign
	}
	st, err := key.Stat()
	if err != nil {
		return false, err
	}
	if st.SubKeyCount > 0 || st.ValueCount != 1 {
		return false, foreign
	}
	return true, nil
}

func install(remove bool) error {
	base, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		return err
	}
	var program []byte
	if !remove {
		self, err := os.Executable()
		if err != nil {
			return err
		}
		program, err = os.ReadFile(self)
		if err != nil {
			return err
		}
	}
	return deploy(base, program, remove, registration{
		check:  checkRegistration,
		create: register,
		remove: func() error { return registry.DeleteKey(registry.CURRENT_USER, regPath) },
	})
}

type registration struct {
	check  func(string) (bool, error)
	create func(string) error
	remove func() error
}

// Tests use a disposable directory and an in-memory registration, never HKCU.
func deploy(base string, program []byte, remove bool, reg registration) error {
	dir := filepath.Join(base, "Rivu-Dev")
	exe := filepath.Join(dir, "Rivu-Host.exe")
	manifest := filepath.Join(dir, "host.json")
	registered, err := reg.check(manifest)
	if err != nil {
		return err
	}
	dirExists, err := inspect(dir, true)
	if err != nil {
		return err
	}
	hasExe, err := inspect(exe, false)
	if err != nil {
		return err
	}
	hasManifest, err := inspect(manifest, false)
	if err != nil {
		return err
	}
	body := hostManifest(exe)
	if hasManifest {
		old, err := os.ReadFile(manifest)
		if err != nil {
			return err
		}
		if !bytes.Equal(old, body) {
			return foreign
		}
	} else if hasExe {
		return foreign
	}
	if remove {
		if hasExe {
			if err = os.Remove(exe); err != nil {
				return err
			}
		}
		if registered {
			if err = reg.remove(); err != nil {
				return err
			}
		}
		if hasManifest {
			if err = os.Remove(manifest); err != nil {
				return err
			}
			// Never remove unknown files or recurse through a user directory.
			_ = os.Remove(dir)
		}
		return nil
	}
	if len(program) == 0 {
		return errors.New("empty program")
	}
	if !dirExists {
		if err = os.Mkdir(dir, 0700); err != nil {
			return err
		}
	}
	// Roll back new files after a failed first install, leaving unrelated files alone.
	complete := false
	defer func() {
		if complete {
			return
		}
		if !hasExe {
			_ = os.Remove(exe)
		}
		if !hasManifest {
			_ = os.Remove(manifest)
		}
		if !dirExists {
			_ = os.Remove(dir)
		}
	}()
	if !hasManifest {
		if err = replace(manifest, body); err != nil {
			return err
		}
	}
	if hasExe {
		prior, err := os.ReadFile(exe)
		if err != nil {
			return err
		}
		if !bytes.Equal(prior, program) {
			if !registered {
				return foreign
			}
			if err = replace(exe, program); err != nil {
				return err
			}
		}
	} else {
		if err = replace(exe, program); err != nil {
			return err
		}
	}
	if !registered {
		if err = reg.create(manifest); err != nil {
			return err
		}
	}
	complete = true
	return nil
}

func register(manifest string) error {
	key, opened, err := registry.CreateKey(registry.CURRENT_USER, regPath, registry.SET_VALUE|registry.WOW64_64KEY)
	if err != nil {
		return err
	}
	if opened {
		key.Close()
		return foreign
	}
	err = key.SetStringValue("", manifest)
	key.Close()
	if err != nil {
		_ = registry.DeleteKey(registry.CURRENT_USER, regPath)
	}
	return err
}
