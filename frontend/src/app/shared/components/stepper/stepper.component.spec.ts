import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StepperComponent } from './stepper.component';

describe('StepperComponent', () => {
  let fixture: ComponentFixture<StepperComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StepperComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(StepperComponent);
    fixture.componentRef.setInput('steps', [
      { id: 'a', label: 'Recipient' },
      { id: 'b', label: 'Amount' },
      { id: 'c', label: 'Result' },
    ]);
    fixture.componentRef.setInput('activeIndex', 1);
    fixture.detectChanges();
  });

  it('marks completed, active, and upcoming steps with aria-current', () => {
    const items = fixture.nativeElement.querySelectorAll('.cb-stepper__item');
    expect(items.length).toBe(3);
    expect(items[0].classList.contains('cb-stepper__item--done')).toBe(true);
    expect(items[1].getAttribute('aria-current')).toBe('step');
    expect(items[2].classList.contains('cb-stepper__item--active')).toBe(false);
  });
});
