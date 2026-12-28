//go:build windows && amd64

package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func mockRegistration(saved *string) registration {
	return registration{
		check: func(path string) (bool, error) {
			if *saved != "" && *saved != path {
				return false, foreign
			}
			return *saved != "", nil
		},
		create: func(path string) error { *saved = path; return nil },
		remove: func() error { *saved = ""; return nil },
	}
}

func TestInstallUpdateRemove(t *testing.T) {
	base := filepath.Join(t.TempDir(), "测试 用户")
	if err := os.Mkdir(base, 0700); err != nil {
		t.Fatal(err)
	}
	var key string
	mock := mockRegistration(&key)
	dir := filepath.Join(base, "Rivu-Dev")
	exe := filepath.Join(dir, "Rivu-Host.exe")
	for _, v := range []string{"v1", "v1", "v2"} {
		if err := deploy(base, []byte(v), false, mock); err != nil {
			t.Fatal(err)
		}
		content, err := os.ReadFile(exe)
		if err != nil || string(content) != v || key != filepath.Join(dir, "host.json") {
			t.Fatal("update failed")
		}
	}
	unrelated := filepath.Join(dir, "untouched.txt")
	if err := os.WriteFile(unrelated, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := deploy(base, nil, true, mock); err != nil {
		t.Fatal(err)
	}
	if key != "" {
		t.Fatal("stale registration")
	}
	if _, err := os.Stat(exe); !os.IsNotExist(err) {
		t.Fatal("stale host")
	}
	if _, err := os.Stat(unrelated); err != nil {
		t.Fatal(err)
	}
	if err := deploy(base, nil, true, mock); err != nil {
		t.Fatal(err)
	}
}
func TestInstallConflictsAndRollback(t *testing.T) {
	base := t.TempDir()
	key := "other"
	mock := mockRegistration(&key)
	dir := filepath.Join(base, "Rivu-Dev")
	if err := deploy(base, []byte("v1"), false, mock); err != foreign {
		t.Fatal("foreign registration accepted")
	}
	key = ""
	mock.create = func(path string) error { return errors.New("registration refused") }
	if err := deploy(base, []byte("v1"), false, mock); err == nil {
		t.Fatal("expected error")
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("rollback failed")
	}
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"Rivu-Host.exe", "host.json"} {
		file := filepath.Join(dir, name)
		if err := os.WriteFile(file, []byte("untouched"), 0600); err != nil {
			t.Fatal(err)
		}
		for _, remove := range []bool{false, true} {
			if err := deploy(base, []byte("v1"), remove, mock); err != foreign {
				t.Fatal("unrelated file touched")
			}
		}
		content, _ := os.ReadFile(file)
		if string(content) != "untouched" {
			t.Fatal("foreign file modified")
		}
		if err := os.Remove(file); err != nil {
			t.Fatal(err)
		}
	}
}
