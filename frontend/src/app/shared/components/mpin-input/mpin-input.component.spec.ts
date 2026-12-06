import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MpinInputComponent } from './mpin-input.component';

describe('MpinInputComponent', () => {
  let fixture: ComponentFixture<MpinInputComponent>;
  let component: MpinInputComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MpinInputComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MpinInputComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('sanitizes non-numeric input and caps at 6 digits', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = '12ab345678';
    input.dispatchEvent(new Event('input'));
    expect(component.value()).toBe('123456');
  });

  it('toggles masked visibility', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    expect(input.type).toBe('password');
    component.toggleReveal();
    fixture.detectChanges();
    expect(input.type).toBe('text');
  });
});
