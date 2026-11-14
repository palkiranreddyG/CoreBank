import { TestBed, ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ConfirmDialogComponent, ConfirmDialogData } from './confirm-dialog.component';

describe('ConfirmDialogComponent', () => {
  let fixture: ComponentFixture<ConfirmDialogComponent>;
  let el: HTMLElement;
  const mockDialogRef = {
    close: vi.fn(),
  };

  const mockData: ConfirmDialogData = {
    title: 'Confirm Action',
    message: 'Are you sure you want to proceed?',
    confirmLabel: 'Proceed',
    cancelLabel: 'Dismiss',
    destructive: true,
  };

  beforeEach(async () => {
    mockDialogRef.close.mockReset();
    await TestBed.configureTestingModule({
      imports: [ConfirmDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: mockData },
        { provide: MatDialogRef, useValue: mockDialogRef },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ConfirmDialogComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should display title and message from data', () => {
    expect(el.querySelector('.confirm-dialog__title')?.textContent?.trim()).toBe('Confirm Action');
    expect(el.querySelector('.confirm-dialog__content')?.textContent?.trim()).toBe('Are you sure you want to proceed?');
  });

  it('should display custom button labels', () => {
    expect(el.querySelector('.confirm-dialog__cancel')?.textContent?.trim()).toBe('Dismiss');
    expect(el.querySelector('.confirm-dialog__confirm')?.textContent?.trim()).toBe('Proceed');
  });

  it('should call dialogRef.close(true) when confirm is clicked', () => {
    const confirmBtn = el.querySelector('.confirm-dialog__confirm') as HTMLButtonElement;
    confirmBtn.click();
    expect(mockDialogRef.close).toHaveBeenCalledWith(true);
  });
});

